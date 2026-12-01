/* eslint-disable @typescript-eslint/no-explicit-any -- Room Design pilot tables are server-only until generated Supabase types include the migration. */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  };
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders() });
}

function isAuthorized(request: Request) {
  const configuredToken = process.env.MERAV_EXTENSION_TOKEN;
  if (!configuredToken) {
    throw new Error("MERAV_EXTENSION_TOKEN is not configured in Studio.");
  }

  const header = request.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  return Boolean(token && token === configuredToken);
}

export const Route = createFileRoute("/api/extension/projects")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: corsHeaders() }),
      GET: async ({ request }) => {
        try {
          if (!isAuthorized(request)) {
            return json({ error: "Extension project list is not authorized." }, 401);
          }

          const [{ data, error }, { data: pilotRows, error: pilotError }, { data: featureFlag, error: flagError }] = await Promise.all([
            supabaseAdmin
              .from("projects")
              .select("id,name,client_name,status,updated_at")
              .order("updated_at", { ascending: false }),
            supabaseAdmin.from("room_design_projects" as any).select("project_id"),
            supabaseAdmin.from("studio_feature_flags" as any).select("enabled").eq("key", "room_design_v2").maybeSingle(),
          ]);
          if (error) throw error;
          if (pilotError || flagError) throw pilotError || flagError;

          const roomDesignProjects = new Set(
            ((pilotRows ?? []) as Array<{ project_id: string }>).map((row) => row.project_id),
          );

          const projects = (data ?? [])
            .map((project) => ({
              id: project.id,
              name: project.name,
              clientName: project.client_name,
              status: project.status,
              archived: project.status === "Complete",
              roomDesignV2: roomDesignProjects.has(project.id),
              // Advertise the new room/item path without enrolling legacy
              // projects or changing what older extensions consider a pilot.
              roomSelections: !roomDesignProjects.has(project.id) || (featureFlag as any)?.enabled === true,
            }))
            .sort((a, b) => Number(a.archived) - Number(b.archived));

          return json({ projects });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load projects.";
          console.error("[Extension Projects] Failed", error);
          return json({ error: message }, 500);
        }
      },
    },
  },
});
