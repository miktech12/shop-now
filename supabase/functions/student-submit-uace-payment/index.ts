import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  try {
    if (req.method !== "POST") {
      return respond({ error: "Method not allowed." }, 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Authentication required." }, 401);
    }

    const accessToken = authHeader.replace("Bearer ", "");

    // Authenticate the student
    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(accessToken);

    if (authError || !user) {
      return respond({ error: "Invalid or expired session." }, 401);
    }

    // Read submitted payment details
    const body = await req.json();

    const {
      combination_id,
      plan_id,
      payment_provider,
      transaction_reference,
    } = body;

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      !uuidRegex.test(combination_id || "") ||
      !uuidRegex.test(plan_id || "")
    ) {
      return respond({ error: "Invalid combination or plan." }, 400);
    }

    const provider = String(payment_provider || "").toUpperCase().trim();

    if (!["MTN_MOMO", "AIRTEL_MONEY"].includes(provider)) {
      return respond({ error: "Invalid payment provider." }, 400);
    }

    const reference = String(transaction_reference || "").trim();

    if (reference.length < 4 || reference.length > 64) {
      return respond({ error: "Invalid transaction reference." }, 400);
    }

    // Use service role only after authenticating the student.
    // Student ID comes from the verified session, never the request body.
    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const { data, error } = await adminClient.rpc(
      "student_submit_uace_payment",
      {
        p_student_id: user.id,
        p_combination_id: combination_id,
        p_plan_id: plan_id,
        p_payment_provider: provider,
        p_transaction_reference: reference,
      },
    );

    if (error) {
      console.error("UACE payment error:", error);

      return respond({
        success: false,
        error: error.message || "Unable to submit payment.",
      }, 400);
    }

    return respond(data);

  } catch (error) {
    console.error("Unexpected error:", error);

    return respond({
      success: false,
      error: "An unexpected error occurred.",
    }, 500);
  }
});
