import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://pumeka.com",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Signed URL lifetime in seconds (5 minutes)
const SIGNED_URL_EXPIRY = 300;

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
      return respond({ error: "Please log in." }, 401);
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

    let body: { resource_id?: unknown };
    try {
      body = await req.json();
    } catch {
      return respond({ error: "Invalid request body." }, 400);
    }

    const resourceId =
      typeof body.resource_id === "string" ? body.resource_id.trim() : "";

    if (!UUID_REGEX.test(resourceId)) {
      return respond({ error: "Invalid resource ID." }, 400);
    }

    const adminClient = createClient(url, serviceKey);

    const { data: resource, error: resourceError } = await adminClient
      .from("learning_resources")
      .select("id, course_id, storage_path, is_published, title")
      .eq("id", resourceId)
      .maybeSingle();

    if (resourceError || !resource) {
      return respond({ error: "Resource not found." }, 404);
    }

    if (!resource.is_published) {
      return respond({ error: "Resource is not yet available." }, 403);
    }

    // Verify the student has an active, non-expired subscription for the
    // resource's course. This check is done server-side so the student can
    // never bypass it from the browser.
    const { data: activeSubscription, error: subError } = await adminClient
      .from("student_subscriptions")
      .select("id, status, ends_at")
      .eq("student_id", user.id)
      .eq("course_id", resource.course_id)
      .eq("status", "active")
      .gt("ends_at", new Date().toISOString())
      .limit(1)
      .maybeSingle();

    if (subError) {
      console.error("Subscription check error:", subError);
      return respond({ error: "Could not verify subscription." }, 500);
    }

    if (!activeSubscription) {
      return respond(
        {
          error:
            "You need an active subscription for this course to access this resource.",
        },
        403,
      );
    }

    const { data: signed, error: signError } = await adminClient.storage
      .from("learning-materials")
      .createSignedUrl(resource.storage_path, SIGNED_URL_EXPIRY);

    if (signError || !signed?.signedUrl) {
      console.error("Signed URL error:", signError);
      return respond(
        { error: "Could not generate download link. Please try again." },
        500,
      );
    }

    return respond({
      success: true,
      resource_id: resource.id,
      title: resource.title,
      signed_url: signed.signedUrl,
      expires_in_seconds: SIGNED_URL_EXPIRY,
    });
  } catch (error) {
    console.error("STUDENT GET RESOURCE LINK ERROR:", error);
    return respond({ error: "An unexpected error occurred." }, 500);
  }
});
