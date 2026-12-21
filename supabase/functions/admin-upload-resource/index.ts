import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://pumeka.com",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/zip",
]);

const ALLOWED_RESOURCE_TYPES = new Set([
  "notes",
  "past_paper",
  "revision",
  "quiz",
  "practical_guide",
  "reference",
  "other",
]);

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

function sanitizeFilename(name: string) {
  return name
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(-100);
}

function buildStoragePath(
  courseId: string,
  resourceType: string,
  filename: string,
) {
  const uniqueId = crypto.randomUUID();
  return `${courseId}/${resourceType}/${uniqueId}-${filename}`;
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

    const adminClient = createClient(url, serviceKey);

    const { data: adminRow, error: adminError } = await adminClient
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError || !adminRow) {
      return respond({ error: "Administrator access denied." }, 403);
    }

    // Request uses multipart/form-data because a file is being uploaded.
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return respond({ error: "Invalid upload request." }, 400);
    }

    const file = formData.get("file");
    const courseId = String(formData.get("course_id") || "").trim();
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const resourceType = String(
      formData.get("resource_type") || "notes",
    ).trim();
    const academicYear = String(formData.get("academic_year") || "").trim();
    const semester = String(formData.get("semester") || "").trim();
    const unit = String(formData.get("unit") || "").trim();
    const topic = String(formData.get("topic") || "").trim();
    const isPublishedRaw = String(
      formData.get("is_published") || "true",
    ).trim().toLowerCase();
    const isPublished = isPublishedRaw !== "false";

    if (!(file instanceof File)) {
      return respond({ error: "A file is required." }, 400);
    }

    if (!courseId) {
      return respond({ error: "Course is required." }, 400);
    }

    if (title.length < 2) {
      return respond({ error: "Title must be at least 2 characters." }, 400);
    }

    if (!ALLOWED_RESOURCE_TYPES.has(resourceType)) {
      return respond({ error: "Invalid resource type." }, 400);
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return respond(
        { error: `Unsupported file type: ${file.type || "unknown"}` },
        400,
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return respond({ error: "File is larger than 50 MB." }, 400);
    }

    const { data: course, error: courseError } = await adminClient
      .from("medical_courses")
      .select("id, course_name")
      .eq("id", courseId)
      .maybeSingle();

    if (courseError || !course) {
      return respond({ error: "Selected course not found." }, 404);
    }

    const safeName = sanitizeFilename(file.name || "resource");
    const storagePath = buildStoragePath(courseId, resourceType, safeName);

    const arrayBuffer = await file.arrayBuffer();

    const { error: uploadError } = await adminClient.storage
      .from("learning-materials")
      .upload(storagePath, arrayBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return respond(
        { error: "Could not upload the file. Please try again." },
        500,
      );
    }

    const { data: inserted, error: insertError } = await adminClient
      .from("learning_resources")
      .insert({
        course_id: courseId,
        academic_year: academicYear || null,
        semester: semester || null,
        unit: unit || null,
        topic: topic || null,
        resource_type: resourceType,
        title,
        description: description || null,
        storage_path: storagePath,
        file_size_bytes: file.size,
        mime_type: file.type,
        is_published: isPublished,
        uploaded_by: user.id,
      })
      .select("*")
      .single();

    if (insertError) {
      console.error("DB insert error:", insertError);
      // Clean up uploaded file to avoid orphaned objects
      await adminClient.storage
        .from("learning-materials")
        .remove([storagePath]);
      return respond(
        { error: "Could not save resource metadata." },
        500,
      );
    }

    return respond({
      success: true,
      message: "Learning resource uploaded successfully.",
      resource: inserted,
    });
  } catch (error) {
    console.error("UPLOAD RESOURCE ERROR:", error);
    return respond({ error: "An unexpected error occurred." }, 500);
  }
});
