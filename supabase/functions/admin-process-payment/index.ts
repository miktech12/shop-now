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
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !anonKey || !serviceKey) {
      return respond({
        error: "Server configuration is incomplete.",
      }, 500);
    }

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

    const adminClient = createClient(url, serviceKey);

    const { data: admin, error: adminError } = await adminClient
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError || !admin) {
      console.error("ADMIN VERIFICATION ERROR:", adminError);

      return respond({
        error: "Administrator access denied.",
      }, 403);
    }

    let body: { payment_id?: unknown; action?: unknown };

    try {
      body = await req.json();
    } catch {
      return respond({ error: "Invalid request body." }, 400);
    }

    const paymentId = body.payment_id;
    const action = body.action;

    if (
      typeof paymentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        paymentId,
      )
    ) {
      return respond({ error: "Invalid payment ID." }, 400);
    }

    if (action !== "approve" && action !== "reject") {
      return respond({ error: "Invalid payment action." }, 400);
    }

    // Retrieve payment.
    const { data: payment, error: paymentError } = await adminClient
      .from("payment_transactions")
      .select("*")
      .eq("id", paymentId)
      .maybeSingle();

    if (paymentError) {
      console.error("PAYMENT LOOKUP ERROR:", paymentError);

      return respond({
        error: "Unable to retrieve payment record.",
        diagnostic: paymentError.message,
      }, 500);
    }

    if (!payment) {
      return respond({ error: "Payment record not found." }, 404);
    }

    if (payment.status !== "pending") {
      return respond({
        error: "This payment has already been processed.",
      }, 409);
    }

    // Retrieve subscription.
    const { data: subscription, error: subscriptionError } =
      await adminClient
        .from("student_subscriptions")
        .select("*")
        .eq("id", payment.subscription_id)
        .maybeSingle();

    if (subscriptionError) {
      console.error("SUBSCRIPTION LOOKUP ERROR:", subscriptionError);

      return respond({
        error: "Unable to retrieve subscription.",
        diagnostic: subscriptionError.message,
      }, 500);
    }

    if (!subscription) {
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

    // Verify subscription plan before approval.
    if (action === "approve") {
      const { data: plan, error: planError } = await adminClient
        .from("subscription_plans")
        .select("*")
        .eq("id", subscription.plan_id)
        .maybeSingle();

      if (planError) {
        console.error("SUBSCRIPTION PLAN LOOKUP ERROR:", {
          message: planError.message,
          code: planError.code,
          details: planError.details,
          hint: planError.hint,
          plan_id: subscription.plan_id,
        });

        return respond({
          error: "Unable to verify subscription plan.",
          diagnostic: planError.message,
        }, 500);
      }

      if (!plan) {
        console.error("SUBSCRIPTION PLAN NOT FOUND:", {
          plan_id: subscription.plan_id,
          subscription_id: subscription.id,
        });

        return respond({
          error: "Subscription plan not found.",
        }, 404);
      }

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
    }

    // Atomic approval/rejection + subscription update inside PostgreSQL.
    const { data: rpcResult, error: rpcError } = await adminClient.rpc(
      "admin_process_payment",
      {
        p_payment_id: paymentId,
        p_action: action,
      },
    );

    if (rpcError) {
      console.error("ADMIN PROCESS PAYMENT RPC ERROR:", {
        message: rpcError.message,
        code: rpcError.code,
        details: rpcError.details,
        hint: rpcError.hint,
      });

      const msg = rpcError.message || "Payment processing failed.";

      if (msg.includes("not found")) {
        return respond({
          error: "Record not found. Refresh and try again.",
        }, 404);
      }

      if (
        msg.includes("not pending") ||
        msg.includes("Duplicate") ||
        msg.includes("already")
      ) {
        return respond({ error: msg }, 409);
      }

      if (
        msg.includes("does not match") ||
        msg.includes("mismatch") ||
        msg.includes("no transaction reference") ||
        msg.includes("Invalid")
      ) {
        return respond({ error: msg }, 400);
      }

      return respond({
        error: "Payment processing failed.",
        diagnostic: msg,
      }, 500);
    }

    if (action === "reject") {
      return respond({
        success: true,
        message: "Payment rejected successfully.",
        result: rpcResult,
      });
    }

    const expiresAt =
      rpcResult &&
      typeof rpcResult === "object" &&
      "ends_at" in rpcResult
        ? (rpcResult as { ends_at: string }).ends_at
        : null;

    return respond({
      success: true,
      message: "Payment approved and subscription activated.",
      subscription_id: subscription.id,
      expires_at: expiresAt,
      result: rpcResult,
    });
  } catch (error) {
    console.error("PAYMENT PROCESSING ERROR:", error);

    return respond({
      error: "An unexpected error occurred.",
    }, 500);
  }
});
