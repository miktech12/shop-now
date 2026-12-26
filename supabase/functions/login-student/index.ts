import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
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

  // Handle browser CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      status: 200,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed." }, 405);
  }

  try {
    const { phone, password } = await req.json();

    if (
      typeof phone !== "string" ||
      typeof password !== "string" ||
      password.length === 0
    ) {
      return respond(
        { error: "Enter your phone and password." },
        400
      );
    }

    // Normalize Ugandan phone numbers
    let mobile = phone.trim().replace(/[\s()-]/g, "");

    if (/^0[0-9]{9}$/.test(mobile)) {
      mobile = "+256" + mobile.slice(1);
    } else if (/^256[0-9]{9}$/.test(mobile)) {
      mobile = "+" + mobile;
    }

    if (!/^\+[1-9]\d{7,14}$/.test(mobile)) {
      return respond(
        { error: "Enter a valid phone number." },
        400
      );
    }

    // Load Supabase environment variables
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!url || !serviceKey || !anonKey) {
      console.error("Login service environment variables are missing.");

      return respond(
        { error: "Login service is not configured." },
        500
      );
    }

    // Admin client: find the student's profile
    const admin = createClient(url, serviceKey);

    const { data: profile, error: profileError } = await admin
      .from("student_profiles")
      .select("id")
      .eq("phone", mobile)
      .maybeSingle();

    if (profileError) {
      console.error("Profile lookup error:", profileError.message);
      return respond(
        { error: "Unable to verify student account. Try again." },
        500
      );
    }

    if (!profile) {
      return respond(
        { error: "Incorrect phone number or password." },
        401
      );
    }

    // Find the corresponding Supabase Auth user
    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(profile.id);

    if (userError || !userData.user?.email) {
      console.error("Auth user lookup failed:", userError?.message);

      return respond(
        { error: "Incorrect phone number or password." },
        401
      );
    }

    // Authenticate using the student's password
    const authClient = createClient(url, anonKey);

    const { data: loginData, error: loginError } =
      await authClient.auth.signInWithPassword({
        email: userData.user.email,
        password,
      });

    if (loginError || !loginData.session) {
      return respond(
        { error: "Incorrect phone number or password." },
        401
      );
    }

    // Return the authenticated session
    return respond({
      success: true,
      session: loginData.session,
    });

  } catch (error) {
    console.error("Login function error:", error);

    return respond(
      { error: "Something went wrong. Try again." },
      500
    );
  }
});
