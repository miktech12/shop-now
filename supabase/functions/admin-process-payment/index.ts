import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://pumeka.com",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  const respond = (data: object, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed." }, 405);
  }

  try {
    // Get environment variables
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !anonKey || !serviceKey) {
      return respond({
        error: "Server configuration is incomplete.",
      }, 500);
    }

    // Verify logged-in user
    const authorization = req.headers.get("Authorization");

    if (!authorization) {
      return respond({ error: "Please log in." }, 401);
    }

    const userClient = createClient(url, anonKey, {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return respond({ error: "Invalid login session." }, 401);
    }

    // Create server-side administrator client
    const adminClient = createClient(url, serviceKey);

    // Verify administrator permissions
    const { data: admin, error: adminError } = await adminClient
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError || !admin) {
      return respond({
        error: "Administrator access denied.",
      }, 403);
    }

    // Read request
    const body = await req.json();

    const paymentId = body.payment_id;
    const action = body.action;

    if (
      typeof paymentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paymentId)
    ) {
      return respond({ error: "Invalid payment ID." }, 400);
    }

    if (!["approve", "reject"].includes(action)) {
      return respond({ error: "Invalid payment action." }, 400);
    }

    // Retrieve payment
    const { data: payment, error: paymentError } =
      await adminClient
        .from("payment_transactions")
        .select("*")
        .eq("id", paymentId)
        .maybeSingle();

    if (paymentError || !payment) {
      return respond({ error: "Payment record not found." }, 404);
    }

    if (payment.status !== "pending") {
      return respond({
        error: "This payment has already been processed.",
      }, 409);
    }

    // Retrieve subscription
    const { data: subscription, error: subscriptionError } =
      await adminClient
        .from("student_subscriptions")
        .select("*")
        .eq("id", payment.subscription_id)
        .maybeSingle();

    if (subscriptionError || !subscription) {
      return respond({ error: "Subscription not found." }, 404);
    }

    if (subscription.student_id !== payment.student_id) {
      return respond({
        error: "Payment and subscription student mismatch.",
      }, 400);
    }

    if (subscription.status !== "pending") {
      return respond({
        error: "Subscription is not pending.",
      }, 409);
    }

    // Reject payment
    if (action === "reject") {
      const { data: rejected, error: rejectError } =
        await adminClient
          .from("payment_transactions")
          .update({
            status: "failed",
            updated_at: new Date().toISOString(),
          })
          .eq("id", paymentId)
          .eq("status", "pending")
          .select("id")
          .maybeSingle();

      if (rejectError || !rejected) {
        return respond({
          error: "Payment rejection failed. Refresh and try again.",
        }, 409);
      }

      return respond({
        success: true,
        message: "Payment rejected successfully.",
      });
    }

    // Retrieve subscription plan
    const { data: plan, error: planError } =
      await adminClient
        .from("subscription_plans")
        .select("*")
        .eq("id", subscription.plan_id)
        .maybeSingle();

    if (planError || !plan) {
      return respond({ error: "Subscription plan not found." }, 404);
    }

    // Verify payment amount
    if (
      !Number.isInteger(payment.amount_ugx) ||
      payment.amount_ugx !== plan.price_ugx
    ) {
      return respond({
        error: "Payment amount does not match the subscription price.",
      }, 400);
    }

    if (
      !Number.isInteger(plan.duration_days) ||
      plan.duration_days <= 0
    ) {
      return respond({
        error: "Invalid subscription duration.",
      }, 400);
    }

    // Activate payment first, using a pending-status condition
    const { data: approvedPayment, error: approvalError } =
      await adminClient
        .from("payment_transactions")
        .update({
          status: "successful",
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

    if (approvalError || !approvedPayment) {
      return respond({
        error: "Payment could not be approved. Refresh and try again.",
      }, 409);
    }

    // Activate subscription
    const startDate = new Date();
    const endDate = new Date(
      startDate.getTime() + plan.duration_days * 24 * 60 * 60 * 1000
    );

    const { data: activatedSubscription, error: activationError } =
      await adminClient
        .from("student_subscriptions")
        .update({
          status: "active",
          starts_at: startDate.toISOString(),
          ends_at: endDate.toISOString(),
          updated_at: startDate.toISOString(),
        })
        .eq("id", subscription.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

    if (activationError || !activatedSubscription) {
      // Attempt to restore payment to pending if activation fails
      await adminClient
        .from("payment_transactions")
        .update({
          status: "pending",
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentId)
        .eq("status", "successful");

      return respond({
        error: "Subscription activation failed. Payment approval was rolled back where possible.",
      }, 500);
    }

    return respond({
      success: true,
      message: "Payment approved and subscription activated.",
      subscription_id: subscription.id,
      expires_at: endDate.toISOString(),
    });

  } catch (error) {
    console.error("PAYMENT PROCESSING ERROR:", error);

    return respond({
      error: "An unexpected error occurred.",
    }, 500);
  }
});
