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
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return respond({
        error: "Server configuration is incomplete.",
      }, 500);
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return respond({ error: "Please log in." }, 401);
    }

    // Verify logged-in user
    const userClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: {
          Authorization: authHeader,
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

    // Create secure administrator client
    const adminClient = createClient(supabaseUrl, serviceKey);

    // Verify administrator UID
    const { data: admin, error: adminError } = await adminClient
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError) {
      console.error("ADMIN CHECK ERROR:", adminError);

      return respond({
        error: "Could not verify administrator permissions.",
        details: adminError.message,
      }, 500);
    }

    if (!admin) {
      return respond({
        error: "Administrator access denied.",
      }, 403);
    }

    // Retrieve students
    const studentsQuery = await adminClient
      .from("student_profiles")
      .select("id, full_name, phone, created_at")
      .order("created_at", { ascending: false });

    // Retrieve subscriptions
    const subscriptionsQuery = await adminClient
      .from("student_subscriptions")
      .select(`
        id,
        student_id,
        course_id,
        plan_id,
        status,
        starts_at,
        ends_at,
        created_at
      `)
      .order("created_at", { ascending: false });

    // Retrieve payments
    const paymentsQuery = await adminClient
      .from("payment_transactions")
      .select(`
        id,
        subscription_id,
        student_id,
        amount_ugx,
        payment_provider,
        status,
        transaction_reference,
        created_at
      `)
      .order("created_at", { ascending: false });

    // Report exact database errors
    if (
      studentsQuery.error ||
      subscriptionsQuery.error ||
      paymentsQuery.error
    ) {
      console.error("STUDENTS ERROR:", studentsQuery.error);
      console.error("SUBSCRIPTIONS ERROR:", subscriptionsQuery.error);
      console.error("PAYMENTS ERROR:", paymentsQuery.error);

      return respond({
        error: "Could not load administrator records.",
        details: {
          students: studentsQuery.error?.message ?? null,
          subscriptions: subscriptionsQuery.error?.message ?? null,
          payments: paymentsQuery.error?.message ?? null,
        },
      }, 500);
    }

    // Return dashboard information
    return respond({
      success: true,
      administrator: user.id,
      students: studentsQuery.data,
      subscriptions: subscriptionsQuery.data,
      payments: paymentsQuery.data,
    });

  } catch (error) {
    console.error("ADMIN DASHBOARD ERROR:", error);

    return respond({
      error: "An unexpected error occurred.",
    }, 500);
  }
});
