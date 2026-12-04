import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/money";
import { validateProjectInvoiceFee, type ProjectInvoiceFee } from "@/lib/projectInvoiceFees";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";

function feesKey(projectId?: string) { return ["projectInvoiceFees", projectId]; }

export function useProjectInvoiceFees(projectId?: string) {
  return useQuery({
    queryKey: feesKey(projectId),
    enabled: !!projectId,
    queryFn: async () => {
      if (!projectId) return [];
      const { data, error } = await supabase.from("project_invoice_fees")
        .select("*").eq("project_id", projectId).order("created_at").order("id");
      if (error) throw error;
      return data;
    },
  });
}

export function ProjectInvoiceFees({ projectId, rows }: { projectId: string; rows: ProjectInvoiceFee[] }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<ProjectInvoiceFee | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const active = rows.filter((row) => row.active);
  const editing = edit && edit !== "new" ? edit : undefined;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy) return;
    setErrorText(null);
    try {
      const form = new FormData(event.currentTarget);
      const patch = validateProjectInvoiceFee(
        String(form.get("name") ?? ""),
        String(form.get("our-cost") ?? ""),
        String(form.get("client-price") ?? ""),
        form.get("taxable") === "on",
      );
      setBusy(true);
      const { data, error } = editing
        ? await supabase.from("project_invoice_fees").update({ ...patch, revision: editing.revision + 1 })
            .eq("project_id", projectId).eq("id", editing.id).eq("revision", editing.revision).select("id").maybeSingle()
        : await supabase.from("project_invoice_fees").insert({ ...patch, project_id: projectId }).select("id").single();
      if (error?.code === "23505") throw new Error("That fee name is already in use for this project.");
      if (error) throw error;
      if (!data) throw new Error("This fee changed. Refresh and reopen it before editing.");
      await qc.invalidateQueries({ queryKey: feesKey(projectId) });
      setEdit(null);
      toast.success("Project fee saved");
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not save the project fee.");
    } finally { setBusy(false); }
  }
  async function toggle(row: ProjectInvoiceFee) {
    if (busy) return;
    setBusy(true);
    setErrorText(null);
    try {
      const { data, error } = await supabase.from("project_invoice_fees")
        .update({ active: !row.active, revision: row.revision + 1 })
        .eq("project_id", projectId).eq("id", row.id).eq("revision", row.revision).select("id").maybeSingle();
      if (error?.code === "23505") throw new Error("A fee with that name is already active.");
      if (error) throw error;
      if (!data) throw new Error("This fee changed. Refresh and try again.");
      await qc.invalidateQueries({ queryKey: feesKey(projectId) });
      if (editing?.id === row.id) setEdit(null);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not update the project fee.");
    } finally { setBusy(false); }
  }
  return (
    <Dialog onOpenChange={(open) => { if (!open) { setEdit(null); setErrorText(null); } }}>
      <DialogTrigger asChild><Button type="button" variant="outline">Project Fees{active.length ? ` (${active.length})` : ""}</Button></DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Project Fees</DialogTitle>
          <DialogDescription>Included on new product invoices for this project. Only the client price appears on the invoice.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No reusable fees for this project.</p>}
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div>
                <p className="font-medium">{row.name}{!row.active && <span className="ml-2 text-xs text-muted-foreground">Inactive</span>}</p>
                <p className="text-sm text-muted-foreground">Our cost {formatMoney(row.our_cost)} · Client price {formatMoney(row.client_price)}{row.taxable ? " · Taxable" : ""}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { setEdit(row); setErrorText(null); }}>Edit</Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void toggle(row)}>{row.active ? "Exclude from new invoices" : "Restore"}</Button>
              </div>
            </div>
          ))}
          {!edit && <Button type="button" onClick={() => { setEdit("new"); setErrorText(null); }} disabled={busy}>Add project fee</Button>}
          {edit && (
            <form key={editing?.id ?? "new"} onSubmit={save} className="grid gap-3 border border-border p-3">
              <label className="text-sm">Fee name<Input name="name" defaultValue={editing?.name} maxLength={120} placeholder="Receiving and installation" required /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">Our cost<Input name="our-cost" defaultValue={editing?.our_cost} inputMode="decimal" placeholder="0.00" required /></label>
                <label className="text-sm">Client price<Input name="client-price" defaultValue={editing?.client_price} inputMode="decimal" placeholder="0.00" required /></label>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxable" defaultChecked={editing?.taxable ?? false} /> Taxable</label>
              <div className="flex gap-2">
                <Button disabled={busy} type="submit">Save fee</Button>
                <Button disabled={busy} type="button" variant="outline" onClick={() => { setEdit(null); setErrorText(null); }}>Cancel</Button>
              </div>
            </form>
          )}
          {errorText && <p role="alert" className="text-sm text-red-800">{errorText}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
