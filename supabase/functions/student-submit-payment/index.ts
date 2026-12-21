import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://pumeka.com",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REF_REGEX = /^[A-Za-z0-9\-_]{4,64}$/;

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
      return respond(
        { error: "Server configuration is incomplete." },
        500,
      );
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization) {
      return respond({ error: "Please log in." }, 401);
    }

    const userClient = createClient(url, anonKey, {
      global: {
        headers: { Authorization: authorization },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return respond({ error: "Invalid login session." }, 401);
    }

    let body: {
      course_id?: unknown;
      plan_id?: unknown;
      payment_provider?: unknown;
      transaction_reference?: unknown;
    };

    try {
      body = await req.json();
    } catch {
      return respond({ error: "Invalid request body." }, 400);
    }

    const courseId =
      typeof body.course_id === "string"
        ? body.course_id.trim()
        : "";

    const planId =
      typeof body.plan_id === "string"
        ? body.plan_id.trim()
        : "";

    const provider =
      typeof body.payment_provider === "string"
        ? body.payment_provider.trim().toUpperCase()
        : "";

    const reference =
      typeof body.transaction_reference === "string"
        ? body.transaction_reference.trim()
        : "";

    if (!UUID_REGEX.test(courseId) || !UUID_REGEX.test(planId)) {
      return respond({ error: "Invalid course or plan." }, 400);
    }

    if (provider !== "MTN_MOMO" && provider !== "AIRTEL_MONEY") {
      return respond({ error: "Invalid payment provider." }, 400);
    }

    if (!REF_REGEX.test(reference)) {
      return respond(
        {
          error:
            "Transaction reference must be 4–64 letters, numbers, dashes or underscores.",
        },
        400,
      );
    }

    const adminClient = createClient(url, serviceKey);

    const { data: result, error: rpcError } =
      await adminClient.rpc("student_submit_payment", {
        p_student_id: user.id,
        p_course_id: courseId,
        p_plan_id: planId,
        p_payment_provider: provider,
        p_transaction_reference: reference,
      });

    if (rpcError) {
      console.error("student_submit_payment RPC error:", rpcError);

      const msg = rpcError.message || "Payment submission failed.";

      if (msg.includes("not found")) {
        return respond({ error: "Course or plan not found." }, 404);
      }

      if (msg.includes("not available")) {
        return respond({ error: msg }, 400);
      }

      if (msg.includes("already")) {
        return respond({ error: msg }, 409);
      }

      if (msg.includes("Invalid") || msg.includes("must be")) {
        return respond({ error: msg }, 400);
      }

      return respond({ error: "Payment submission failed." }, 500);
    }

    const resultObject =
      typeof result === "object" && result !== null
        ? (result as Record<string, unknown>)
        : {};

    return respond({
      success: true,
      message:
        "Payment details submitted. Your payment is pending administrator verification.",
      ...resultObject,
    });
  } catch (error) {
    console.error("STUDENT PAYMENT SUBMIT ERROR:", error);

    return respond({ error: "An unexpected error occurred." }, 500);
  }
});
