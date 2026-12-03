import { useEffect, useRef, useState } from "react";
import calendarStyles from "@/assets/project-calendar-studio.css?raw";
import { supabase } from "@/integrations/supabase/client";

type Person = { id: string; email: string };
type Calendar = { version: number; people: Person[]; projects: unknown[]; events: unknown[]; dismissedReminderIds: string[] };
type Workspace = { revision: number; state: Calendar };
// The calendar migration postdates the checked-in schema types.
const workspace = () => (supabase as any).from("project_calendar_workspace");

export function SharedProjectCalendar() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState("");
  const [status, setStatus] = useState("Opening the Studio calendar…");

  useEffect(() => {
    let active = true;
    let revision = 0;
    let saved = "";
    let pending = "";
    let busy = false;
    let conflict = false;
    let dismissKey = "";

    async function save() {
      if (!active || busy || conflict || !pending || pending === saved) return;
      busy = true;
      const snapshot = pending;
      setStatus("Saving changes…");
      try {
        const { data, error } = await workspace().update({
          revision: revision + 1, state: JSON.parse(snapshot),
        }).eq("id", 1).eq("revision", revision).select("revision").maybeSingle();
        if (!active) return;
        if (error) throw error;
        if (!data) {
          conflict = true;
          setStatus("The calendar changed in another session. Download your backup before reloading.");
          return;
        }
        revision = data.revision;
        saved = snapshot;
        setStatus("Saved to Studio");
      } catch {
        if (active) setStatus("Couldn’t save to Studio. Retrying while this page is open.");
      } finally {
        busy = false;
      }
    }

    function edited(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== "null" || event.data?.type !== "calendar-edit") return;
      const value: Calendar = event.data.state;
      if (value?.version !== 1 || !Array.isArray(value.events) || !Array.isArray(value.dismissedReminderIds)) return;
      try { localStorage.setItem(dismissKey, JSON.stringify(value.dismissedReminderIds)); } catch { /* Device storage may be unavailable. */ }
      pending = JSON.stringify({ ...value, dismissedReminderIds: [] });
      void save();
    }

    function beforeLeave(event: BeforeUnloadEvent) {
      if (pending && pending !== saved) event.preventDefault();
    }

    async function open() {
      const { data: session } = await supabase.auth.getUser();
      if (!session.user) throw new Error("Sign in to Studio to open the calendar.");
      const { data, error } = await workspace().select("revision,state").eq("id", 1).maybeSingle();
      if (error) throw new Error("Studio couldn’t load the shared calendar. Refresh to retry.");
      if (!data) throw new Error("The calendar is available to active Studio employees.");
      const row = data as Workspace;
      const template = (await import("@/assets/project-calendar-ui.html?raw")).default;
      if (!active) return;
      revision = row.revision;
      saved = JSON.stringify({ ...row.state, dismissedReminderIds: [] });
      dismissKey = "merav.calendar.dismissed." + session.user.id;
      let dismissed: string[] = [];
      try { dismissed = JSON.parse(localStorage.getItem(dismissKey) || "[]"); } catch { /* Start with no dismissals. */ }
      const email = session.user.email?.toLowerCase();
      const viewer = row.state.people.find(p => p.email && p.email.toLowerCase() === email)?.id ?? session.user.id;
      const encode = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
      const boot = '<script>window.calendarOrigin=' + encode(location.origin) + ';window.calendarViewer=' + encode(viewer) + ';window.calendarInitial=' + encode({...row.state, dismissedReminderIds: Array.isArray(dismissed) ? dismissed : []}) + ';</script>';
      setPage(template.replace("<!--STUDIO_CALENDAR_BOOT-->", () => boot).replace("</head>", () => `<style>${calendarStyles}</style></head>`));
      setStatus("Shared Studio calendar · Email reminders are previews");
    }
    window.addEventListener("message", edited);
    window.addEventListener("beforeunload", beforeLeave);
    const retry = window.setInterval(save, 3000);
    open().catch(error => { if (active) setStatus(error.message); });
    return () => {
      active = false;
      window.clearInterval(retry);
      window.removeEventListener("message", edited);
      window.removeEventListener("beforeunload", beforeLeave);
    };
  }, []);

  const [history, setHistory] = useState<string[]>([]);
  async function loadHistory() {
    const { data, error } = await (supabase as any).from("project_calendar_reminder_previews")
      .select("title,recipient_name,channel,due_at").order("due_at", { ascending: false }).limit(100);
    setHistory(error ? ["Couldn’t load reminder previews."] : data.length ? data.map(
      (row: {title:string;recipient_name:string;channel:string;due_at:string}) =>
        new Date(row.due_at).toLocaleString("en-US", {timeZone:"America/Phoenix"}) + " · " + row.title + " · " + row.recipient_name + " · " + row.channel
    ) : ["No reminders have come due yet."]);
  }
  return <section>
    <p role="status" className="px-4 py-2 text-xs text-muted-foreground">{status}</p>
    {page && <details className="px-4 text-xs" onToggle={event => { if (event.currentTarget.open) void loadHistory(); }}><summary>Reminder previews</summary><ul>{history.map((line, i) => <li key={i}>{line}</li>)}</ul></details>}
    {page && <iframe ref={frame} srcDoc={page} title="Studio project calendar"
      sandbox="allow-scripts allow-downloads allow-modals" className="block h-[90dvh] w-full border-0" />}
  </section>;
}
