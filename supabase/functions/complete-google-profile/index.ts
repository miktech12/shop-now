import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://pumeka.com",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function normalizePhone(raw: string): string | null {
  let mobile = raw.trim().replace(/[\s()-]/g, "");

  if (/^0[0-9]{9}$/.test(mobile)) {
    mobile = "+256" + mobile.slice(1);
  } else if (/^256[0-9]{9}$/.test(mobile)) {
    mobile = "+" + mobile;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(mobile)) return null;
  return mobile;
}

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
      return respond({ error: "Server configuration is incomplete." }, 500);
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization) {
      return respond({ error: "Please sign in first." }, 401);
    }

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return respond({ error: "Invalid login session." }, 401);
    }

    if (!user.email) {
      return respond(
        {
          error:
            "Your Google account did not provide an email address. Please use a different Google account.",
        },
        400,
      );
    }

    const adminClient = createClient(url, serviceKey);

    // 1. If the profile already exists, treat as success and tell the client.
    const { data: existingProfile, error: existingError } = await adminClient
      .from("student_profiles")
      .select("id, full_name, phone")
      .eq("id", user.id)
      .maybeSingle();

    if (existingError) {
      console.error("Existing profile lookup error:", existingError);
      return respond({ error: "Could not verify your account." }, 500);
    }

    if (existingProfile) {
      return respond({
        success: true,
        already_completed: true,
        profile: existingProfile,
      });
    }

    // 2. Validate request body
    let body: {
      full_name?: unknown;
      phone?: unknown;
      password?: unknown;
    };

    try {
      body = await req.json();
    } catch {
      return respond({ error: "Invalid request body." }, 400);
    }

    const fullName =
      typeof body.full_name === "string" ? body.full_name.trim() : "";
    const phoneRaw =
      typeof body.phone === "string" ? body.phone : "";
    const password =
      typeof body.password === "string" ? body.password : "";

    if (fullName.length < 2 || fullName.length > 100) {
      return respond(
        { error: "Please enter your full name (2–100 characters)." },
        400,
      );
    }

    const mobile = normalizePhone(phoneRaw);
    if (!mobile) {
      return respond({ error: "Enter a valid phone number." }, 400);
    }

    if (password.length < 8) {
      return respond(
        { error: "Password must contain at least 8 characters." },
        400,
      );
    }

    // 3. Check the phone number is not already used by another account
    const { data: phoneOwner, error: phoneError } = await adminClient
      .from("student_profiles")
      .select("id")
      .eq("phone", mobile)
      .maybeSingle();

    if (phoneError) {
      console.error("Phone lookup error:", phoneError);
      return respond({ error: "Could not verify your phone number." }, 500);
    }

    if (phoneOwner && phoneOwner.id !== user.id) {
      return respond(
        {
          error:
            "This phone number is already registered to another account. Please log in with your phone number and password instead.",
        },
        409,
      );
    }

    // 4. Set the password on the Google auth user so phone + password
    //    login works for this account from now on.
    const { error: passwordError } = await adminClient.auth.admin.updateUserById(
      user.id,
      { password },
    );

    if (passwordError) {
      console.error("Set password error:", passwordError);
      return respond(
        { error: "Could not set your password. Please try again." },
        500,
      );
    }

    // 5. Create the student_profiles row
    const { data: newProfile, error: insertError } = await adminClient
      .from("student_profiles")
      .insert({
        id: user.id,
        full_name: fullName,
        phone: mobile,
      })
      .select("id, full_name, phone")
      .single();

    if (insertError) {
      console.error("Profile insert error:", insertError);

      if (insertError.code === "23505") {
        return respond(
          {
            error:
              "This phone number is already registered to another account. Please log in with your phone number and password instead.",
          },
          409,
        );
      }

      return respond(
        { error: "Could not create your student profile. Please try again." },
        500,
      );
    }

    return respond({
      success: true,
      profile: newProfile,
    });
  } catch (error) {
    console.error("COMPLETE GOOGLE PROFILE ERROR:", error);
    return respond({ error: "An unexpected error occurred." }, 500);
  }
});
