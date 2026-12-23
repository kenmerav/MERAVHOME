import { invoiceFeesFromProject, mergeProjectInvoiceFees, type ProductInvoiceServiceFee, type ProjectInvoiceFee } from "@/lib/projectInvoiceFees";
import { FileText, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { assertInvoiceProductsLinked, unlinkedInvoiceProducts } from "@/lib/procurementInvoiceLinks";
import { saveAndPrintInvoice } from "@/lib/saveAndPrintInvoice";
import { printProductEstimate } from "@/lib/printProductEstimate";
import { getProcurementEstimate, saveProcurementEstimate, type ProcurementEstimateVersion } from "@/lib/procurementEstimates";
import type { Json } from "@/integrations/supabase/types";
import { normalizeSupabaseImageUrl, supabaseImageTransformUrl } from "@/lib/local-assets";
import { formatMoney as formatKnownMoney, isKnownPrice, moneyValue, normalizeMoneyInput, parseQuotedLineTotal, type QuotedPricing } from "@/lib/money";
import { invoiceQuantityInput, invoiceQuantityNumber, invoiceQuantityReady, specQuantityUnit, specQuantityUnitLabel, validSpecQuantityUnit, type SpecQuantityUnit } from "@/lib/specQuantity";
import { supabase } from "@/integrations/supabase/client";
import { accuracyInvoiceTerms } from "@/lib/designAccuracyProjection";
import { inferProductPriceUnit, materialPriceUnit, productPriceUnit, type ProductPriceUnit } from "@/lib/productPriceUnit";
import { productInvoiceDiscount, productInvoiceDiscountLineIssues } from "@/lib/productInvoiceDiscount";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

type ProcurementInvoiceItem = {
  id: string;
  room_product?: {
    approval_status?: string | null;
    product?: {
      id: string;
      name: string;
      category: string;
      vendor: string | null;
      image_url: string | null;
      price: string | null;
      retail_price?: string | null;
      price_unit?: ProductPriceUnit | null;
      unit_cost: string | null;
      shipping: string | null;
      finish: string | null;
      dimensions: string | null;
      sku: string | null;
      product_url: string | null;
    } | null;
    room?: {
      id: string;
      name: string;
    } | null;
  } | null;
  material?: {
    id?: string | null;
    design_accuracy_fact?: import("@/lib/designAccuracy").AccuracyOutput | null;
    client_product_name: string | null;
    category: string | null;
    image_url: string | null;
    quantity: number | null;
    quantity_tbd?: boolean;
    quoted_line_total?: number | null;
    quoted_line_pricing?: QuotedPricing | null;
    quantity_unit?: SpecQuantityUnit;
    color: string | null;
    product_url: string | null;
    cad_label: string | null;
    notes: string | null;
  } | null;
};

type ProductInvoicePricing = {
  unitPrice: string;
  quotedLineTotal?: string;
  quotedAmounts?: boolean;
  retailUnitPrice: string;
  priceUnit: ProductPriceUnit | null;
  unitCost: string;
  shipping: string;
};

type ProductInvoiceQuantity = {
  quantity: string;
  quantityUnit: SpecQuantityUnit;
};

type ProductInvoiceLine = ProductInvoicePricing & ProductInvoiceQuantity & {
  sourceId: string;
  materialId?: string;
  procurementSourceId?: string;
  productId: string | null;
  selected: boolean;
  approvalStatus: string;
  name: string;
  // Undefined uses the automatic subtitle; an empty string explicitly hides it.
  subtitleOverride?: string;
  vendor: string;
  room: string;
  category: string;
  imageUrl: string;
  productUrl: string;
  finish: string;
  dimensions: string;
  sku: string;
  procurementPricing?: ProductInvoicePricing;
  procurementQuantity?: ProductInvoiceQuantity;
  sourceAvailable?: boolean;
};

type ProductInvoiceDraft = {
  invoiceName: string;
  invoiceDate: string;
  dueDate: string;
  terms: string;
  clientName: string;
  projectName: string;
  paid: string;
  taxRate: string;
  stripeLink: string;
  stripePaymentLinkId: string;
  notes: string;
  showProductLinks: boolean;
  showItemSubtitles: boolean;
  showVendorNames: boolean;
  showDesignerDiscount: boolean;
  lines: ProductInvoiceLine[];
  serviceFees: ProductInvoiceServiceFee[];
};

type ProductInvoiceApprovalFilter = "all" | "approved" | "not_approved" | "declined";
type ProductDocumentType = "invoice" | "estimate";
const invalidServiceFeeMessage = "Enter a name and a positive dollar amount for each service fee.";

export function ProductInvoiceCreator({
  projectId,
  projectName,
  clientName,
  items,
  defaultTaxRate,
  onlyApproved = false,
  buttonLabel = "Create Invoice / Estimate",
  disabled,
  onSaved,
  sourceDraft,
  sourceInvoiceName,
  projectFees,
  initialEstimateId,
  onEstimateSaved,
}: {
  projectId: string | null;
  projectName: string;
  clientName: string;
  items: ProcurementInvoiceItem[];
  defaultTaxRate: string;
  onlyApproved?: boolean;
  buttonLabel?: string;
  disabled?: boolean;
  onSaved?: (invoiceId: string) => void;
  sourceDraft?: unknown;
  sourceInvoiceName?: string;
  projectFees?: readonly ProjectInvoiceFee[];
  initialEstimateId?: string;
  onEstimateSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [approvalFilter, setApprovalFilter] = useState<ProductInvoiceApprovalFilter>("all");
  const [roomFilter, setRoomFilter] = useState("__all");
  const [categoryFilter, setCategoryFilter] = useState("__all");
  const [newFeeId, setNewFeeId] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState<ProductDocumentType>("invoice");
  const [estimateNotes, setEstimateNotes] = useState("");
  const [showEstimateProductLinks, setShowEstimateProductLinks] = useState(false);
  const [estimateName, setEstimateName] = useState("Product Estimate");
  const [estimateVersion, setEstimateVersion] = useState<ProcurementEstimateVersion | null>(null);
  const [lastSavedEstimate, setLastSavedEstimate] = useState<string | null>(null);
  const openingEstimate = useRef(false);
  const [loadingEstimate, setLoadingEstimate] = useState(false);
  const isEstimate = documentType === "estimate";
  const [draft, setDraft] = useState<ProductInvoiceDraft>(() =>
    makeProductInvoiceDraft({ projectName, clientName, items, defaultTaxRate, onlyApproved, sourceDraft, projectFees }),
  );

  const totals = useMemo(() => productInvoiceTotals(draft), [draft]);
  const discount = useMemo(() => productInvoiceDiscount(draft.lines), [draft.lines]);
  const selectedCount = draft.lines.filter((line) => line.selected).length;
  const roomOptions = useMemo(
    () => uniqueSorted(draft.lines.map((line) => line.room).filter(Boolean)),
    [draft.lines],
  );
  const categoryOptions = useMemo(
    () => uniqueSorted(draft.lines.map((line) => line.category).filter(Boolean)),
    [draft.lines],
  );
  const visibleLines = useMemo(
    () =>
      draft.lines.filter((line) => {
        if (roomFilter !== "__all" && line.room !== roomFilter) return false;
        if (categoryFilter !== "__all" && line.category !== categoryFilter) return false;
        if (approvalFilter === "approved" && line.approvalStatus !== "approved") return false;
        if (approvalFilter === "declined" && line.approvalStatus !== "declined") return false;
        if (approvalFilter === "not_approved" && line.approvalStatus === "approved") return false;
        return true;
      }),
    [approvalFilter, categoryFilter, draft.lines, roomFilter],
  );
  const visibleSourceIds = useMemo(
    () => new Set(visibleLines.map((line) => line.sourceId)),
    [visibleLines],
  );
  const invalidQuantities = draft.lines.filter((line) => line.selected && !invoiceQuantityReady(line.quantity, line.quantityUnit));
  const invalidCurrentPrices = draft.lines.filter((line) =>
    line.selected && line.sourceAvailable &&
    (line.quotedLineTotal !== undefined
      ? !Number.isFinite(invoiceQuotedLineTotal(line.quotedLineTotal))
      : !isKnownPrice(line.unitPrice) || !priceMatchesQuantityUnit(line.priceUnit, line.quantityUnit)),
  );
  const unlinkedProducts = unlinkedInvoiceProducts(draft.lines, items);
  const invalidServiceFees = totals.serviceFees.length !== draft.serviceFees.length;
  const canCreate = !!projectId && (selectedCount > 0 || totals.serviceFees.length > 0) && totals.total > 0 && invalidQuantities.length === 0 && unlinkedProducts.length === 0 && invalidCurrentPrices.length === 0 && !invalidServiceFees && (!draft.showDesignerDiscount || discount.incomplete === 0);
  const html = useMemo(
    () => buildProductInvoiceHtml(draft, totals, documentType, estimateNotes, showEstimateProductLinks),
    [draft, totals, documentType, estimateNotes, showEstimateProductLinks],
  );

  const updateDraft = (patch: Partial<ProductInvoiceDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const updateLine = (sourceId: string, patch: Partial<ProductInvoiceLine>) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line) =>
        line.sourceId === sourceId ? { ...line, ...patch } : line,
      ),
    }));
  };
  const updateServiceFees = (edit: (fees: ProductInvoiceServiceFee[]) => ProductInvoiceServiceFee[]) => {
    setDraft((current) => {
      const next = { ...current, serviceFees: edit(current.serviceFees) };
      if (
        (current.stripeLink || current.stripePaymentLinkId) &&
        Math.round(productInvoiceTotals(current).balance * 100) !== Math.round(productInvoiceTotals(next).balance * 100)
      ) {
        return { ...next, stripeLink: "", stripePaymentLinkId: "" };
      }
      return next;
    });
  };
  const updateServiceFee = (id: string, patch: Partial<Omit<ProductInvoiceServiceFee, "id">>) => {
    updateServiceFees((fees) => fees.map((fee) => fee.id === id ? { ...fee, ...patch } : fee));
  };
  const addServiceFee = () => {
    const fee = { id: crypto.randomUUID(), name: "", amount: "", taxable: false };
    updateServiceFees((fees) => [...fees, fee]);
    setNewFeeId(fee.id);
  };

  const generateStripeLink = async () => {
    if (isEstimate || !projectId) return;
    if (unlinkedProducts.length) return toast.error("Connect the missing products in Procurement first.");
    if (invalidServiceFees) return toast.error(invalidServiceFeeMessage);
    if (!canCreate) return toast.error(draft.showDesignerDiscount && discount.incomplete ? "Check prices, quantities and units before showing the discount." : "Add a product or a fee with a client price first.");
    setGeneratingLink(true);
    try {
      if (draft.lines.some(line => line.selected)) {
        assertInvoiceProductsLinked(draft.lines, (await db.listProcurement()).filter(item => item.room_product?.room?.project?.id === projectId));
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Sign in as Ken or Katie to create payment links.");
      const res = await fetch("/api/create-stripe-payment-link", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: `${draft.invoiceName || "Product Invoice"} - ${draft.clientName || draft.projectName}`,
          amount: Math.max(totals.balance, 0),
          description: `${selectedCount} product${selectedCount === 1 ? "" : "s"} for ${draft.projectName}`,
          metadata: {
            invoice_type: "product_invoice",
            project_id: projectId,
          },
        }),
      });
      const body = await res.json();
      if (!res.ok || !body?.url) throw new Error(body?.error || "Could not create payment link.");
      updateDraft({ stripeLink: body.url, stripePaymentLinkId: body.id || "" });
      toast.success("Stripe payment link added");
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not create Stripe payment link."));
    } finally {
      setGeneratingLink(false);
    }
  };

  const saveInvoice = async (download = false) => {
    if (isEstimate || saveInProgress.current || generatingLink) return;
    if (!projectId)
      return toast.error("Choose a single project before creating a product invoice.");
    if (unlinkedProducts.length) return toast.error("Connect the missing products in Procurement first.");
    if (invalidServiceFees) return toast.error(invalidServiceFeeMessage);
    if (!canCreate) return toast.error(draft.showDesignerDiscount && discount.incomplete ? "Check prices, quantities and units before showing the discount." : "Add a product or a fee with a client price before saving.");
    saveInProgress.current = true;
    setSaving(true);
    try {
      const finalHtml = buildProductInvoiceHtml(draft, totals);
      const fileName = `${draft.invoiceName || "Product Invoice"} - ${draft.projectName}`;
      const persist = () => db.createFinancialInvoice(
        {
          project_id: projectId,
          file_name: fileName,
          pdf_data_url: htmlDataUrl(finalHtml),
          invoice_date: draft.invoiceDate || null,
          client_name: draft.clientName || null,
          provider_name: "MERAV INTERIORS",
          total_amount: totals.total,
          paid_amount: totals.paid,
          balance_due: totals.balance,
          client_visible: true,
          raw_text: JSON.stringify({
            type: "product_invoice",
            draft,
            totals,
          }),
        },
        [
          {
            project_id: projectId,
            label: "Product Invoice Balance",
            amount: totals.balance,
            due_date: draft.dueDate || null,
            status: totals.balance <= 0 ? "paid" : "due",
            notes: draft.stripeLink ? `Stripe payment link: ${draft.stripeLink}` : null,
            stripe_payment_link_id: draft.stripePaymentLinkId || null,
            stripe_checkout_session_id: null,
            stripe_payment_intent_id: null,
            paid_at: null,
            sort_order: 0,
          },
        ],
      );
      const finishSave = (invoice: { id: string }) => {
        toast.success("Product invoice saved");
        setOpen(false);
        onSaved?.(invoice.id);
      };
      if (download) {
        await saveAndPrintInvoice({ html: finalHtml, fileName, save: persist, onSaved: finishSave });
      } else {
        const saved = await persist();
        if (!saved) throw new Error("Could not save the invoice. Please try again.");
        finishSave(saved);
      }
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not save product invoice."));
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  const downloadEstimate = async () => {
    if (!isEstimate || !canCreate || saveInProgress.current || generatingLink) return;
    try {
      await printProductEstimate(html, `${draft.projectName.trim() || "Project"} - ${estimateName.trim() || "Product Estimate"}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not open the estimate PDF. Please try again."));
    }
  };

  const estimateDraft = useMemo(() => makeEstimateSnapshot(draft, estimateNotes, showEstimateProductLinks), [draft, estimateNotes, showEstimateProductLinks]);
  const estimateFingerprint = isEstimate ? JSON.stringify([estimateName.trim(), estimateDraft]) : null;
  const estimateHasEdits = isEstimate && estimateFingerprint !== lastSavedEstimate;

  const saveEstimate = async (convert = false) => {
    if (!isEstimate || !projectId || (convert && !canCreate) || saveInProgress.current || generatingLink) return;
    const name = estimateName.trim();
    if (!name || name.length > 120) return toast.error("Enter an estimate name of 1–120 characters.");
    saveInProgress.current = true;
    setSaving(true);
    try {
      if (!estimateVersion || estimateHasEdits || convert) {
        const saved = await saveProcurementEstimate(projectId, name, estimateDraft, estimateVersion);
        setEstimateVersion(saved);
        setLastSavedEstimate(estimateFingerprint);
        onEstimateSaved?.();
      }
      if (convert) {
        setDraft(invoiceDraftFromEstimate(estimateDraft.draft));
        setDocumentType("invoice");
        toast.success("Invoice draft ready to review. No invoice has been saved yet.");
      } else {
        toast.success("Estimate saved");
      }
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the estimate."));
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  const openEditor = async (next: boolean) => {
    if (saveInProgress.current || openingEstimate.current || generatingLink) return;
    if (!next && estimateHasEdits && (estimateVersion || canCreate) && !window.confirm("Close without saving your estimate changes?")) return;
    if (next && !open) {
      if (initialEstimateId && projectId) {
        openingEstimate.current = true;
        setLoadingEstimate(true);
        try {
          const stored = await getProcurementEstimate(projectId, initialEstimateId);
          const snapshot = readEstimateSnapshot(stored.snapshot);
          setDraft(snapshot.draft);
          setEstimateName(stored.name);
          setEstimateVersion({ id: stored.id, revision: stored.revision });
          setEstimateNotes(snapshot.draft.notes);
          setShowEstimateProductLinks(snapshot.draft.showProductLinks);
          setLastSavedEstimate(JSON.stringify([stored.name, snapshot]));
          setDocumentType("estimate");
        } catch (error) {
          toast.error(errorMessage(error, "Could not open the estimate."));
          return;
        } finally {
          openingEstimate.current = false;
          setLoadingEstimate(false);
        }
      } else {
        setDraft(makeProductInvoiceDraft({ projectName, clientName, items, defaultTaxRate, onlyApproved, sourceDraft, projectFees }));
        setDocumentType("invoice");
        setEstimateName("Product Estimate");
        setEstimateVersion(null);
        setLastSavedEstimate(null);
        setEstimateNotes("");
        setShowEstimateProductLinks(false);
      }
      setNewFeeId(null);
      setApprovalFilter("all"); setRoomFilter("__all"); setCategoryFilter("__all");
    }
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => void openEditor(next)}>
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={disabled || loadingEstimate}
          className="inline-flex w-full sm:w-auto items-center justify-center gap-2 px-5 py-3 bg-ink text-primary-foreground text-sm disabled:opacity-40"
        >
          {initialEstimateId ? <FileText className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {loadingEstimate ? "Opening estimate…" : buttonLabel}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-[96vw] max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal">
            {isEstimate ? "Create Product Estimate" : "Create Product Invoice"}
          </DialogTitle>
        </DialogHeader>

        {!projectId && (
          <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Choose a single project in Procurement first.
          </div>
        )}

        <fieldset disabled={saving || generatingLink} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6">
          <div className="space-y-6">
            <div>
              <label className="block">
                <span className="eyebrow mb-2 block">Document type</span>
                <select
                  className="border border-border bg-background px-3 py-2 text-sm"
                  value={documentType}
                  onChange={(event) => setDocumentType(event.target.value === "estimate" ? "estimate" : "invoice")}
                >
                  <option value="invoice">Invoice</option>
                  <option value="estimate">Estimate</option>
                </select>
              </label>
              {isEstimate && <p className="mt-2 text-sm text-muted-foreground">Save Estimate keeps your edits in Studio. Download / Print only makes a PDF.</p>}
            </div>
            <button type="button" onClick={addServiceFee} className="inline-flex items-center gap-2 border border-border px-3 py-2 text-sm hover:border-ink lg:hidden">
              <Plus className="h-4 w-4" /> Add Fee
            </button>
            {sourceInvoiceName && <p className="border border-border bg-bone/30 p-3 text-sm">New draft based on {sourceInvoiceName}, with quantity, pricing, and shipping updates from Procurement.</p>}
            {unlinkedProducts.length > 0 && (
              <div role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                These selected products are missing or no longer match Procurement. Restore their exact product links or remove them from this draft before creating an invoice or payment link.
                <ul className="mt-2 list-disc pl-5">{unlinkedProducts.map(line => <li key={line.key}>{line.name}{line.room ? ` — ${line.room}` : ""}</li>)}</ul>
              </div>
            )}
            {draft.lines.some((line) => line.quantity === "TBD") && (
              <p className="border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Items with TBD quantities start unchecked. Confirm their quantity before including them.</p>
            )}
            {invalidQuantities.length > 0 && (
              <div role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                Enter a known, positive quantity for every selected item before saving, downloading, or creating a payment link.
                <ul className="mt-2 list-disc pl-5">{invalidQuantities.map((line) => <li key={line.sourceId}>{line.name}{line.room ? ` — ${line.room}` : ""}</li>)}</ul>
              </div>
            )}
            {invalidCurrentPrices.length > 0 && (
              <div role="alert" className="border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                Review the client price and quantity unit for these items before saving. For changes made in Procurement, reopen the draft to pick them up.
                <ul className="mt-2 list-disc pl-5">{invalidCurrentPrices.map((line) => <li key={line.sourceId}>{line.name}{line.room ? ` — ${line.room}` : ""}</li>)}</ul>
              </div>
            )}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {isEstimate ? <Field label="Estimate Name" value={estimateName} onChange={setEstimateName} /> : <Field
                label="Invoice Name"
                value={draft.invoiceName}
                onChange={(value) => updateDraft({ invoiceName: value })}
              />}
              <Field
                label="Project"
                value={draft.projectName}
                onChange={(value) => updateDraft({ projectName: value })}
              />
              <Field
                label="Client"
                value={draft.clientName}
                onChange={(value) => updateDraft({ clientName: value })}
              />
              <Field
                label={isEstimate ? "Estimate Date" : "Invoice Date"}
                type="date"
                value={draft.invoiceDate}
                onChange={(value) => updateDraft({ invoiceDate: value })}
              />
              {!isEstimate && <>
                <Field
                  label="Due Date"
                  type="date"
                  value={draft.dueDate}
                  onChange={(value) => updateDraft({ dueDate: value })}
                />
                <Field
                  label="Terms"
                  value={draft.terms}
                  onChange={(value) => updateDraft({ terms: value })}
                />
              </>}
              <Field
                label="Tax Rate"
                value={draft.taxRate}
                onChange={(value) => updateDraft({ taxRate: value })}
                suffix="%"
              />
              {!isEstimate && <>
                <Field
                  label="Paid"
                  value={draft.paid}
                  onChange={(value) => updateDraft({ paid: value })}
                />
                <div>
                  <Label className="eyebrow mb-2 block">Stripe Link</Label>
                  <div className="flex gap-2">
                    <Input
                      value={draft.stripeLink}
                      onChange={(event) => updateDraft({ stripeLink: event.target.value })}
                    />
                    <button
                      type="button"
                      onClick={generateStripeLink}
                      disabled={saving || generatingLink || !canCreate}
                      className="shrink-0 px-4 py-2 border border-border text-sm hover:border-ink disabled:opacity-40"
                    >
                      {generatingLink ? "Creating..." : "Generate"}
                    </button>
                  </div>
                </div>
              </>}
            </section>

            <section className="border border-border">
              <div className="p-4 border-b border-border space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="eyebrow mb-1">{isEstimate ? "Estimate Items" : "Invoice Items"}</div>
                    <div className="text-sm text-muted-foreground">
                      {selectedCount} selected · {visibleLines.length} visible of{" "}
                      {draft.lines.length} from the current procurement view.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        lines: current.lines.map((line) =>
                          visibleSourceIds.has(line.sourceId) ? { ...line, selected: true } : line,
                        ),
                      }))
                    }
                    className="text-sm underline-offset-4 hover:underline"
                  >
                    Select visible
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <FilterSelect
                    label="Approved"
                    value={approvalFilter}
                    onChange={(value) => setApprovalFilter(value as ProductInvoiceApprovalFilter)}
                    options={[
                      { value: "all", label: "All approval statuses" },
                      { value: "approved", label: "Approved only" },
                      { value: "not_approved", label: "Not approved" },
                      { value: "declined", label: "Changes requested" },
                    ]}
                  />
                  <FilterSelect
                    label="Room"
                    value={roomFilter}
                    onChange={setRoomFilter}
                    options={[
                      { value: "__all", label: "All rooms" },
                      ...roomOptions.map((room) => ({ value: room, label: room })),
                    ]}
                  />
                  <FilterSelect
                    label="Category"
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    options={[
                      { value: "__all", label: "All categories" },
                      ...categoryOptions.map((category) => ({
                        value: category,
                        label: category,
                      })),
                    ]}
                  />
                </div>
              </div>
              <div className="mobile-card-scroll">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] tracking-[0.15em] uppercase text-muted-foreground border-b border-border bg-bone/30">
                      <th className="px-3 py-3 w-10"></th>
                      <th className="px-3 py-3 min-w-[240px]">Product</th>
                      <th className="px-3 py-3 min-w-[140px]">Room</th>
                      <th className="px-3 py-3 min-w-[90px] text-right">Qty</th>
                      <th className="px-3 py-3 min-w-[130px] text-right">Client Price</th>
                      <th className="px-3 py-3 min-w-[120px] text-right">Total Shipping</th>
                      <th className="px-3 py-3 min-w-[130px] text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLines.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-12 text-center text-sm text-muted-foreground"
                        >
                          No products in this procurement view yet.
                        </td>
                      </tr>
                    )}
                    {visibleLines.map((line) => {
                      const lineTotal = line.selected ? lineSubtotal(line) : 0;
                      return (
                        <tr key={line.sourceId} className="border-b border-border align-top">
                          <td className="px-3 py-4">
                            <Checkbox
                              checked={line.selected}
                              onCheckedChange={(checked) =>
                                updateLine(line.sourceId, { selected: checked === true })
                              }
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex gap-3">
                              <div className="h-14 w-14 shrink-0 bg-bone border border-border overflow-hidden">
                                {line.imageUrl && (
                                  <img
                                    src={normalizeSupabaseImageUrl(line.imageUrl)}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="min-w-[190px] space-y-2">
                                <Input
                                  value={line.name}
                                  onChange={(event) =>
                                    updateLine(line.sourceId, { name: event.target.value })
                                  }
                                />
                                {draft.showItemSubtitles && <div>
                                  <div className="mb-1 flex items-center justify-between gap-2">
                                    <span className="text-[11px] text-muted-foreground">PDF subtitle</span>
                                    {line.subtitleOverride !== undefined && (
                                      <button
                                        type="button"
                                        className="text-[11px] underline underline-offset-2"
                                        aria-label={`Use automatic subtitle for ${line.name}`}
                                        onClick={() => updateLine(line.sourceId, { subtitleOverride: undefined })}
                                      >Use automatic</button>
                                    )}
                                  </div>
                                  <Input
                                    aria-label={`PDF subtitle for ${line.name}`}
                                    value={productLineSubtitle(line, draft.showVendorNames)}
                                    placeholder="Blank hides this subtitle"
                                    onChange={(event) =>
                                      updateLine(line.sourceId, { subtitleOverride: event.target.value })
                                    }
                                    className="h-8 text-xs"
                                  />
                                </div>}
                                <div className="text-[11px] text-muted-foreground">
                                  {[line.vendor, line.finish, line.sku]
                                    .filter(Boolean)
                                    .join(" - ") || "No vendor details"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <Input
                              value={line.room}
                              onChange={(event) =>
                                updateLine(line.sourceId, { room: event.target.value })
                              }
                            />
                          </td>
                          <td className="px-3 py-3">
                            <Input
                              value={line.quantity}
                              onChange={(event) =>
                                updateLine(line.sourceId, { quantity: event.target.value })
                              }
                              className="text-right"
                            />
                            <div className="mt-1 text-right text-xs text-muted-foreground">{specQuantityUnitLabel(line.quantityUnit)}</div>
                          </td>
                          <td className="px-3 py-3">
                            <Input
                              aria-label={`Price for ${line.name}`}
                              value={line.quotedLineTotal ?? line.unitPrice}
                              onChange={(event) =>
                                updateLine(line.sourceId, line.quotedLineTotal !== undefined
                                  ? { quotedLineTotal: event.target.value }
                                  : { unitPrice: normalizeMoneyInput(event.target.value) ?? "" })
                              }
                              className="text-right"
                            />
                            <label className="mt-2 block text-xs text-muted-foreground">
                              Price is per
                              <select aria-label={`Price basis for ${line.name}`}
                                value={line.quotedLineTotal !== undefined ? "total" : line.priceUnit ?? ""}
                                onChange={(event) => {
                                  const basis = event.target.value;
                                  updateLine(line.sourceId, basis === "total"
                                    ? { quotedLineTotal: "" }
                                    : { quotedLineTotal: undefined, priceUnit: productPriceUnit(basis), ...(line.quotedAmounts ? { quotedAmounts: false, retailUnitPrice: "", unitCost: "", shipping: "" } : {}) });
                                }}
                                className="mt-1 h-9 w-full border border-input bg-background px-2 text-xs text-ink">
                                <option value="">Choose price basis</option>
                                <option value="unit">Per unit</option>
                                <option value="sq_ft">Per sq ft</option>
                                <option value="total">Total</option>
                              </select>
                            </label>
                          </td>
                          <td className="px-3 py-3">
                            <Input
                              value={line.shipping}
                              onChange={(event) =>
                                updateLine(line.sourceId, {
                                  shipping: normalizeMoneyInput(event.target.value) ?? "",
                                })
                              }
                              className="text-right"
                            />
                          </td>
                          <td className="px-3 py-4 text-right font-medium">
                            {formatMoney(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <div>
              <Label className="eyebrow mb-2 block">Notes</Label>
              <Textarea
                value={isEstimate ? estimateNotes : draft.notes}
                onChange={(event) => isEstimate ? setEstimateNotes(event.target.value) : updateDraft({ notes: event.target.value })}
                placeholder={isEstimate ? "Optional estimate notes..." : "Optional invoice notes..."}
              />
            </div>
          </div>

          <aside className="space-y-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={isEstimate ? showEstimateProductLinks : draft.showProductLinks}
                onCheckedChange={(checked) => isEstimate
                  ? setShowEstimateProductLinks(checked === true)
                  : updateDraft({ showProductLinks: checked === true })}
              />
              Include clickable product links
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={draft.showItemSubtitles}
                onCheckedChange={(checked) => updateDraft({ showItemSubtitles: checked === true })}
              />
              {isEstimate ? "Show item subtitles on estimate" : "Show item subtitles on invoice"}
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={draft.showVendorNames}
                disabled={!draft.showItemSubtitles}
                onCheckedChange={(checked) => updateDraft({ showVendorNames: checked === true })}
              />
              {isEstimate ? "Show vendor names on estimate" : "Show vendor names on invoice"}
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox checked={draft.showDesignerDiscount} onCheckedChange={(checked) => updateDraft({ showDesignerDiscount: checked === true })} />
              {isEstimate ? "Show designer discount on estimate" : "Show designer discount on invoice"}
            </label>
            {draft.showDesignerDiscount && (discount.incomplete > 0 ? (
              <div role="alert" className="border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Check these selected items before showing the discount. You can edit client prices and price basis here; correct any invalid retail price in Procurement. A blank retail price uses the client price.
                <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5">
                  {draft.lines.filter((line) => productInvoiceDiscountLineIssues(line).length > 0).map((line) => (
                    <li key={line.sourceId}>{line.name}{line.room ? ` — ${line.room}` : ""}: {productInvoiceDiscountLineIssues(line).join(", ")}</li>
                  ))}
                </ul>
              </div>
            ) : <>
              <SummaryStat label="Full retail price" value={discount.retail} />
              <SummaryStat label="Designer discount" value={discount.discount === 0 ? 0 : -discount.discount} />
            </>)}
            <SummaryStat label="Subtotal" value={totals.subtotal} />
            <SummaryStat label="Shipping" value={totals.shipping} />
            <section aria-label="Invoice fees" className="border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="eyebrow">Fees</h3>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 border border-border px-3 py-2 text-sm hover:border-ink"
                  onClick={addServiceFee}
                >
                  <Plus className="h-4 w-4" /> Add Fee
                </button>
              </div>
              {draft.serviceFees.map((fee) => (
                <div key={fee.id} className="mt-3 space-y-2 border-t border-border pt-3">
                  {fee.projectFeeId && <p className="text-xs text-muted-foreground">Saved project fee. To change it for future invoices, edit Project Fees in Procurement.</p>}
                  <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">Fee name</span>
                      <Input
                        autoFocus={fee.id === newFeeId}
                        value={fee.name}
                        readOnly={!!fee.projectFeeId}
                        onChange={(event) => updateServiceFee(fee.id, { name: event.target.value })}
                        placeholder="Installation"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">Amount</span>
                      <Input
                        inputMode="decimal"
                        value={fee.amount}
                        readOnly={!!fee.projectFeeId}
                        onChange={(event) => updateServiceFee(fee.id, { amount: event.target.value })}
                        placeholder="0.00"
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={fee.taxable}
                        disabled={!!fee.projectFeeId}
                        onCheckedChange={(checked) => updateServiceFee(fee.id, { taxable: checked === true })}
                      />
                      Taxable
                    </label>
                    <button
                      type="button"
                      aria-label={fee.name.trim() ? `Remove ${fee.name.trim()} fee` : "Remove fee"}
                      className="text-sm underline-offset-4 hover:underline"
                      onClick={() => updateServiceFees((fees) => fees.filter((entry) => entry.id !== fee.id))}
                    >
                      {fee.projectFeeId ? (isEstimate ? "Omit from this estimate" : "Omit from this invoice") : "Remove"}
                    </button>
                  </div>
                </div>
              ))}
              {invalidServiceFees && (
                <p role="alert" className="mt-3 text-sm text-amber-900">{invalidServiceFeeMessage}</p>
              )}
            </section>
            {totals.serviceFees.map((fee) => (
              <SummaryStat key={fee.id} label={fee.name} value={fee.amount} />
            ))}
            <SummaryStat label={`Tax (${draft.taxRate || "0"}%)`} value={totals.tax} />
            <SummaryStat label={isEstimate ? "Estimated Total" : "Total"} value={totals.total} strong />
            {isEstimate ? <>
              {estimateVersion && <div role="status" className="text-xs text-muted-foreground">{estimateHasEdits ? "Unsaved estimate changes" : "Estimate saved"}</div>}
              <button type="button" onClick={() => void saveEstimate()}
                disabled={saving || generatingLink || !projectId || !estimateName.trim()}
                className="w-full px-4 py-3 border border-border text-sm hover:border-ink disabled:opacity-40">
                {saving ? "Saving…" : "Save Estimate"}
              </button>
              <button
                type="button"
                onClick={downloadEstimate}
                disabled={saving || generatingLink || !canCreate}
                className="inline-flex w-full items-center justify-center gap-2 px-4 py-3 bg-ink text-primary-foreground text-sm disabled:opacity-40"
              >
                <FileText className="w-4 h-4" /> Download / Print Estimate PDF
              </button>
              <button type="button" onClick={() => void saveEstimate(true)}
                disabled={saving || generatingLink || !canCreate}
                className="w-full px-4 py-3 border border-border text-sm hover:border-ink disabled:opacity-40">
                Convert to Invoice
              </button>
            </> : <>
              <SummaryStat label="Balance" value={totals.balance} strong />
              <button
                type="button"
                onClick={() => saveInvoice(true)}
                disabled={saving || generatingLink || !canCreate}
                className="inline-flex w-full items-center justify-center gap-2 px-4 py-3 border border-border text-sm hover:border-ink disabled:opacity-40"
              >
                <FileText className="w-4 h-4" /> {saving ? "Saving..." : "Save & Download / Print PDF"}
              </button>
              <button
                type="button"
                onClick={() => saveInvoice()}
                disabled={saving || generatingLink || !canCreate}
                className="inline-flex w-full items-center justify-center gap-2 px-4 py-3 bg-ink text-primary-foreground text-sm disabled:opacity-40"
              >
                {saving ? "Saving..." : "Save Invoice"}
              </button>
            </>}
          </aside>
        </fieldset>

        <section>
          <div className="eyebrow mb-3">Live Preview</div>
          <iframe
            title={isEstimate ? "Product estimate preview" : "Product invoice preview"}
            srcDoc={html}
            className="h-[720px] w-full border border-border bg-white"
          />
        </section>
      </DialogContent>
    </Dialog>
  );
}

// Keep an exact quote snapshot, not a copy refreshed from procurement prices.
export function makeEstimateSnapshot(draft: ProductInvoiceDraft, notes: string, showProductLinks: boolean) {
  return { version: 1 as const, draft: {
    ...draft, notes, showProductLinks,
    invoiceName: "Product Invoice", paid: "", dueDate: "", terms: "Due upon receipt",
    stripeLink: "", stripePaymentLinkId: "",
  } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readEstimateSnapshot(value: Json): ReturnType<typeof makeEstimateSnapshot> {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.draft)) {
    throw new Error("This estimate could not be read.");
  }
  const draft = value.draft;
  const strings = ["invoiceDate", "projectName", "clientName", "taxRate", "notes"];
  if (!strings.every((key) => typeof draft[key] === "string")
    || !Array.isArray(draft.lines) || !Array.isArray(draft.serviceFees)
    || !draft.lines.every((line: unknown) => isRecord(line)
      && ["sourceId", "name", "room", "category", "vendor", "finish", "imageUrl", "productUrl", "quantity", "unitPrice", "shipping", "unitCost", "retailUnitPrice"].every((key) => typeof line[key] === "string"))
    || !draft.serviceFees.every((fee: unknown) => isRecord(fee) && typeof fee.id === "string" && typeof fee.name === "string" && typeof fee.amount === "string")) {
    throw new Error("This estimate could not be read.");
  }
  return makeEstimateSnapshot(draft as ProductInvoiceDraft, draft.notes as string, draft.showProductLinks === true);
}

export function invoiceDraftFromEstimate(draft: ProductInvoiceDraft, invoiceDate = new Date().toISOString().slice(0, 10)) {
  return { ...makeEstimateSnapshot(draft, draft.notes, draft.showProductLinks).draft, invoiceDate };
}

export function makeProductInvoiceDraft({
  projectName,
  clientName,
  items,
  defaultTaxRate,
  onlyApproved,
  sourceDraft,
  projectFees = [],
}: {
  projectName: string;
  clientName: string;
  items: ProcurementInvoiceItem[];
  defaultTaxRate: string;
  onlyApproved: boolean;
  sourceDraft?: unknown;
  projectFees?: readonly ProjectInvoiceFee[];
}): ProductInvoiceDraft {
  const today = new Date().toISOString().slice(0, 10);
  const draft: ProductInvoiceDraft = {
    invoiceName: "Product Invoice",
    invoiceDate: today,
    dueDate: "",
    terms: "Due upon receipt",
    clientName,
    projectName,
    paid: "",
    taxRate: defaultTaxRate || "0",
    stripeLink: "",
    stripePaymentLinkId: "",
    notes: "",
    showProductLinks: false,
    showItemSubtitles: true,
    showVendorNames: true,
    showDesignerDiscount: false,
    serviceFees: invoiceFeesFromProject(projectFees),
    lines: (onlyApproved
      ? items.filter((item) => item.room_product?.approval_status === "approved")
      : items
    ).map((item) => {
      const product = item.room_product?.product;
      const material = item.material;
      const accuracyTerms = material?.design_accuracy_fact ? accuracyInvoiceTerms(material.design_accuracy_fact) : null;
      const procurementQuantity: ProductInvoiceQuantity = {
        quantity: accuracyTerms?.quantity ?? invoiceQuantityInput(material),
        quantityUnit: accuracyTerms?.quantityUnit ?? specQuantityUnit(material ?? { quantity: null }),
      };
      const quote = material?.quoted_line_total != null ? material.quoted_line_pricing : null;
      const quotedAmount = (value: number | null) => value == null ? "" : value.toFixed(2);
      const procurementPricing: ProductInvoicePricing = {
        unitPrice: normalizeMoneyInput(accuracyTerms ? accuracyTerms.unitPrice : product?.price) || "",
        quotedLineTotal: material?.quoted_line_total?.toFixed(2),
        quotedAmounts: Boolean(quote),
        retailUnitPrice: quote ? quotedAmount(quote.retail) : normalizeMoneyInput(product?.retail_price) || "",
        priceUnit: materialPriceUnit({ ...material, product }),
        unitCost: quote ? quotedAmount(quote.cost) : normalizeMoneyInput(product?.unit_cost) || "",
        shipping: quote ? quotedAmount(quote.shipping) : normalizeMoneyInput(product?.shipping) || "",
      };
      return {
        sourceId: material?.id || item.id,
        materialId: material?.id || undefined,
        procurementSourceId: item.id,
        productId: product?.id ?? null,
        selected: accuracyTerms?.selected ?? (material?.quantity_tbd !== true),
        name: material?.client_product_name || product?.name || "Product",
        vendor: product?.vendor || "",
        room: item.room_product?.room?.name || "",
        category: material?.category || product?.category || "",
        approvalStatus: item.room_product?.approval_status || "undecided",
        imageUrl: material?.image_url || product?.image_url || "",
        productUrl: material?.product_url || product?.product_url || "",
        finish: material?.color || product?.finish || "",
        dimensions: product?.dimensions || "",
        sku: product?.sku || "",
        ...procurementQuantity,
        procurementQuantity,
        ...procurementPricing,
        procurementPricing,
      };
    }),
  };
  return sourceDraft ? copyProductInvoiceDraft(draft, sourceDraft) : draft;
}

/** Refresh Procurement values while keeping invoice-only edits whose source value is unchanged. */
export function copyProductInvoiceDraft(base: ProductInvoiceDraft, saved: unknown): ProductInvoiceDraft {
  if (!saved || typeof saved !== "object") throw new Error("This invoice has no saved item details.");
  const source = saved as Record<string, unknown>;
  if (!Array.isArray(source.lines)) throw new Error("This invoice has no saved item details.");
  const stringValue = (value: unknown, fallback = "") => typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : fallback;
  const lines = source.lines.flatMap((value, index): ProductInvoiceLine[] => {
    if (!value || typeof value !== "object" || value.selected === false) return [];
    const row = value as Record<string, unknown>;
    const sourceId = stringValue(row.sourceId) || `saved-invoice-line-${index}`;
    const savedMaterialId = typeof row.materialId === "string" ? row.materialId : undefined;
    const ids = new Set([sourceId, savedMaterialId].filter(Boolean));
    const matches = base.lines.filter(line => [line.sourceId, line.materialId, line.procurementSourceId].some(id => id && ids.has(id)));
    const matchingLine = matches.length === 1 ? matches[0] : undefined;
    const savedProductId = typeof row.productId === "string" ? row.productId : null;
    const current = matchingLine?.productId && (!savedProductId || savedProductId === matchingLine.productId)
      ? matchingLine
      : undefined;
    const name = stringValue(row.name, current?.name || "Product");
    const category = stringValue(row.category, current?.category);
    const productUrl = stringValue(row.productUrl, current?.productUrl);
    const previousPricing = row.procurementPricing && typeof row.procurementPricing === "object"
      ? row.procurementPricing as Partial<ProductInvoicePricing>
      : undefined;
    const priceBasisChanged = current && previousPricing?.priceUnit !== current.priceUnit;
    const updatedPrice = <K extends keyof ProductInvoicePricing>(key: K, savedValue: ProductInvoicePricing[K]) =>
      current && (priceBasisChanged || previousPricing?.[key] !== current[key]) ? current[key] : savedValue;
    const unitPrice = updatedPrice("unitPrice", stringValue(row.unitPrice, current?.unitPrice));
    const priceUnit = updatedPrice("priceUnit", row.priceUnit === undefined
      ? current?.priceUnit ?? inferProductPriceUnit({ name, category, product_url: productUrl, price: unitPrice })
      : productPriceUnit(row.priceUnit));
    const savedQuantityUnit = validSpecQuantityUnit(row.quantityUnit) ? row.quantityUnit : current?.quantityUnit ?? "count";
    const previousQuantity = row.procurementQuantity && typeof row.procurementQuantity === "object"
      ? row.procurementQuantity as Partial<ProductInvoiceQuantity>
      : undefined;
    const quantityChanged = current && (
      previousQuantity?.quantity !== current.quantity ||
      previousQuantity?.quantityUnit !== current.quantityUnit
    );
    const currentQuantity = current &&
      (quantityChanged || (
        !priceMatchesQuantityUnit(priceUnit, savedQuantityUnit) &&
        priceMatchesQuantityUnit(priceUnit, current.quantityUnit)
      ))
      ? current
      : undefined;
    return [{
      sourceId: current?.sourceId ?? sourceId,
      materialId: current?.materialId ?? savedMaterialId,
      procurementSourceId: current?.procurementSourceId,
      productId: savedProductId ?? current?.productId ?? null,
      selected: currentQuantity?.selected ?? true,
      approvalStatus: stringValue(row.approvalStatus, current?.approvalStatus || "undecided"),
      name,
      subtitleOverride: typeof row.subtitleOverride === "string" ? row.subtitleOverride : undefined,
      vendor: stringValue(row.vendor, current?.vendor),
      room: stringValue(row.room, current?.room),
      category,
      imageUrl: stringValue(row.imageUrl).trim() || current?.imageUrl || "",
      productUrl,
      finish: stringValue(row.finish, current?.finish),
      dimensions: stringValue(row.dimensions, current?.dimensions),
      sku: stringValue(row.sku, current?.sku),
      quantity: currentQuantity?.quantity ?? stringValue(row.quantity, current?.quantity),
      quantityUnit: currentQuantity?.quantityUnit ?? savedQuantityUnit,
      procurementQuantity: current
        ? { quantity: current.quantity, quantityUnit: current.quantityUnit }
        : undefined,
      unitPrice,
      quotedLineTotal: current && (current.quotedLineTotal || "") !== (previousPricing?.quotedLineTotal || "")
        ? current.quotedLineTotal
        : stringValue(row.quotedLineTotal, current?.quotedLineTotal).trim() || undefined,
      quotedAmounts: updatedPrice("quotedAmounts", row.quotedAmounts === true),
      retailUnitPrice: updatedPrice("retailUnitPrice", stringValue(row.retailUnitPrice, current?.retailUnitPrice)),
      priceUnit,
      unitCost: updatedPrice("unitCost", stringValue(row.unitCost, current?.unitCost)),
      shipping: updatedPrice("shipping", stringValue(row.shipping, current?.shipping)),
      procurementPricing: current?.procurementPricing,
      sourceAvailable: Boolean(current),
    }];
  });
  const serviceFees = Array.isArray(source.serviceFees)
    ? source.serviceFees.flatMap((value, index): ProductInvoiceServiceFee[] => {
        if (!value || typeof value !== "object") return [];
        const fee = value as Record<string, unknown>;
        return [{
          id: `saved-service-fee-${index}`,
          name: stringValue(fee.name),
          amount: stringValue(fee.amount),
          taxable: fee.taxable === true,
          ...(typeof fee.projectFeeId === "string" ? { projectFeeId: fee.projectFeeId } : {}),
        }];
      })
    : [];
  return {
    ...base,
    invoiceName: `${stringValue(source.invoiceName, "Product Invoice")} (Copy)`,
    terms: stringValue(source.terms, base.terms),
    taxRate: stringValue(source.taxRate, base.taxRate),
    notes: stringValue(source.notes),
    showProductLinks: source.showProductLinks === true,
    showItemSubtitles: source.showItemSubtitles !== false,
    showVendorNames: source.showVendorNames !== false,
    showDesignerDiscount: source.showDesignerDiscount === true,
    lines,
    serviceFees: mergeProjectInvoiceFees(base.serviceFees, serviceFees),
  };
}

function priceMatchesQuantityUnit(priceUnit: ProductPriceUnit | null, quantityUnit: SpecQuantityUnit) {
  return priceUnit === null || (priceUnit === "sq_ft") === (quantityUnit === "square_feet");
}

export function productInvoiceTotals(draft: ProductInvoiceDraft) {
  const selected = draft.lines.filter((line) => line.selected);
  const subtotal = selected.reduce(
    (sum, line) => sum + lineProductSubtotal(line),
    0,
  );
  const shipping = selected.reduce(
    (sum, line) => sum + lineShipping(line),
    0,
  );
  const serviceFees = draft.serviceFees.flatMap((fee) => {
    const name = fee.name.trim();
    const amount = moneyValue(fee.amount);
    const validAmount = /^\$?\s*(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/.test(fee.amount.trim()) &&
      amount > 0 && Number.isSafeInteger(Math.round(amount * 100));
    return name && validAmount ? [{ ...fee, name, amount }] : [];
  });
  const feeSubtotal = serviceFees.reduce((sum, fee) => sum + fee.amount, 0);
  const taxableFees = serviceFees.reduce((sum, fee) => sum + (fee.taxable ? fee.amount : 0), 0);
  const tax = (subtotal + taxableFees) * ((Number(draft.taxRate) || 0) / 100);
  const paid = moneyValue(draft.paid);
  const total = subtotal + shipping + feeSubtotal + tax;
  return { subtotal, shipping, serviceFees, tax, paid, total, balance: Math.max(total - paid, 0) };
}

function lineSubtotal(line: ProductInvoiceLine) {
  return lineProductSubtotal(line) + lineShipping(line);
}

function lineShipping(line: ProductInvoiceLine) {
  return moneyValue(line.shipping);
}

function lineProductSubtotal(line: ProductInvoiceLine) {
  if (line.quotedLineTotal !== undefined) return invoiceQuotedLineTotal(line.quotedLineTotal);
  return moneyValue(line.unitPrice) * quantityValue(line.quantity);
}

function invoiceQuotedLineTotal(value: string) {
  try { return parseQuotedLineTotal(value) ?? Number.NaN; }
  catch { return Number.NaN; }
}

function quantityValue(value: string) {
  // Invalid quantities propagate an unavailable total; canCreate blocks saving/payment.
  return invoiceQuantityNumber(value) ?? Number.NaN;
}

function formatMoney(value: number) { return Number.isFinite(value) ? formatKnownMoney(value) : "TBD"; }

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div>
      <Label className="eyebrow mb-2 block">{label}</Label>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full border border-input bg-background px-3 py-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  suffix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  suffix?: string;
}) {
  return (
    <div>
      <Label className="eyebrow mb-2 block">{label}</Label>
      <div className="relative">
        <Input
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={suffix ? "pr-8" : undefined}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

function uniqueSorted(values: string[]) {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

function SummaryStat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="border border-border p-4">
      <div className="eyebrow mb-2">{label}</div>
      <div className={`font-display ${strong ? "text-3xl" : "text-2xl"}`}>{formatMoney(value)}</div>
    </div>
  );
}

export function buildProductInvoiceHtml(
  draft: ProductInvoiceDraft,
  totals: ReturnType<typeof productInvoiceTotals>,
  documentType: ProductDocumentType = "invoice",
  estimateNotes = "",
  showEstimateProductLinks = false,
) {
  const isEstimate = documentType === "estimate";
  const includeProductLinks = isEstimate ? showEstimateProductLinks : draft.showProductLinks;
  const notes = isEstimate ? estimateNotes : draft.notes;
  const selected = draft.lines.filter((line) => line.selected);
  const discount = productInvoiceDiscount(draft.lines);
  const rooms = new Map<string, { name: string; lines: ProductInvoiceLine[] }>();
  for (const line of selected) {
    const roomName = line.room.trim() || "Unassigned";
    const roomKey = roomName.toLocaleLowerCase();
    const group = rooms.get(roomKey) ?? { name: roomName, lines: [] };
    group.lines.push(line);
    rooms.set(roomKey, group);
  }
  const groupedRooms = [...rooms.entries()].sort(([a], [b]) => a === "unassigned" ? 1 : b === "unassigned" ? -1 : 0);
  const columns = `<div class="invoice-row column-heading" role="row"><div class="cell" role="columnheader">Product</div><div class="cell" role="columnheader">Qty</div><div class="cell" role="columnheader">Unit Price</div><div class="cell" role="columnheader">Total</div></div>`;
  const rows = groupedRooms.map(([, room]) => `
    <div class="room-heading" role="rowheader">${escapeHtml(room.name)}</div>
    ${room.lines.map((line) => {
      const productLink = includeProductLinks ? safeProductLink(line.productUrl) : null;
      const name = escapeHtml(line.name);
      const subtitle = draft.showItemSubtitles !== false
        ? productLineSubtitle(line, draft.showVendorNames).trim()
        : "";
      return `
    <div class="invoice-row" role="row">
      <div class="cell" role="cell">
        <div class="product-line">
          ${
            line.imageUrl
              ? `<img class="product-image" src="${escapeHtml(invoiceThumbnailUrl(line.imageUrl))}" alt="${escapeHtml(line.name)}" />`
              : `<div class="product-image placeholder"></div>`
          }
          <div>
            <strong>${productLink ? `<a class="product-title-link" href="${escapeHtml(productLink)}" target="_blank" rel="noopener noreferrer">${name}</a>` : name}</strong>
            ${subtitle ? `<div class="muted">${escapeHtml(subtitle)}</div>` : ""}
          </div>
        </div>
      </div>
      <div class="cell center" role="cell">${escapeHtml(line.quantity)}${line.quantityUnit === "square_feet" ? " Sq Ft" : ""}</div>
      <div class="cell right" role="cell">${line.quotedLineTotal?.trim() ? "Quoted total" : formatMoney(moneyValue(line.unitPrice))}</div>
      <div class="cell right" role="cell">${formatMoney(lineProductSubtotal(line))}</div>
    </div>
  `;
    }).join("")}
  `).join("");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(isEstimate ? "Product Estimate" : draft.invoiceName || "Product Invoice")}</title>
  <style>
    @page { size: letter; margin: 0.35in; }
    @media print { .page { width: 100% !important; min-height: 0 !important; padding: 0 !important; } }
    body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #111; background: #fff; }
    .page { width: 8.5in; min-height: 10.5in; padding: 0.15in 0.25in; box-sizing: border-box; }
    .brand { text-align: center; margin: 0.05in 0 0.45in; }
    .logo { font-size: 58px; line-height: 0.95; letter-spacing: -0.08em; font-weight: 400; }
    .byline { margin-top: 14px; font-family: Arial, sans-serif; letter-spacing: 0.42em; color: #999; font-size: 14px; }
    .top { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5in; font-size: 14px; margin-bottom: 0.35in; }
    .title { text-align: right; font-size: 25px; font-weight: 700; margin-bottom: 0.25in; }
    .meta { display: grid; grid-template-columns: 0.85in 1fr; gap: 0.12in; }
    .invoice-table { width: 100%; font-size: 13px; }
    .invoice-row { display: grid; grid-template-columns: 58% 10% 16% 16%; break-inside: avoid; page-break-inside: avoid; }
    .cell { border-right: 1px solid #000; border-bottom: 1px solid #000; padding: 0.08in; display: flex; align-items: center; min-width: 0; }
    .cell:first-child { border-left: 1px solid #000; }
    .column-heading .cell { background: #e9e7de; border-top: 1px solid #000; font-weight: 700; }
    .room-heading { break-after: avoid; page-break-after: avoid; }
    .room-heading { background: #f4f1ea; border: 1px solid #000; border-top: 0; padding: 0.08in; font-family: Arial, sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .product-line { display: flex; align-items: center; gap: 0.12in; min-width: 0; overflow-wrap: anywhere; }
    .product-image { width: 0.72in; height: 0.72in; object-fit: contain; background: #f7f5ef; flex: 0 0 auto; }
    .product-image.placeholder { display: none; }
    .center { justify-content: center; text-align: center; }
    .right { justify-content: flex-end; text-align: right; }
    .muted { margin-top: 5px; color: #666; font-size: 11px; font-family: Arial, sans-serif; }
    .summary { width: 3.1in; margin-left: auto; margin-top: 0.3in; font-size: 14px; }
    @media print { .summary { break-inside: avoid; page-break-inside: avoid; } }
    .summary-row { display: grid; grid-template-columns: 1fr 1.2in; gap: 0.08in; text-align: right; margin: 0.065in 0; }
    .total { border: 1px solid #000; background: #e9e7de; padding: 0.08in; font-size: 18px; font-weight: 700; text-align: center; display: block; }
    .pay { display: grid; grid-template-columns: 1fr 1.2in; border: 2px solid #000; margin: 0.22in 0; }
    .pay div { background: #e9e7de; padding: 0.05in 0.08in; font-weight: 700; text-align: center; }
    .pay div + div { border-left: 1px solid #000; text-align: right; }
    .notes { margin-top: 0.25in; font-size: 12px; line-height: 1.45; }
    a { color: #00f; text-decoration: underline; }
    .product-title-link { color: inherit; text-underline-offset: 0.15em; }
  </style>
</head>
<body>
  <main class="page">
    <section class="brand">
      <div class="logo">MERAV INTERIORS</div>
      <div class="byline">BY KATIE ROBERTS</div>
    </section>
    <section class="top">
      <div>
        <div><strong>Client:</strong><span style="margin-left:0.45in">${escapeHtml(draft.clientName || "Client Name")}</span></div>
        <div style="margin-top:0.45in; display:grid; grid-template-columns:0.8in 1fr;">
          <strong>Provider:</strong>
          <span>MERAV INTERIORS<br><a href="mailto:katie@meravinteriors.com">katie@meravinteriors.com</a></span>
        </div>
      </div>
      <div>
        <div class="title">${isEstimate ? "PRODUCT ESTIMATE" : "PRODUCT INVOICE"}</div>
        <div class="meta">
          <strong>Project:</strong><span>${escapeHtml(draft.projectName || "Project")}</span>
          <strong>Date:</strong><span>${escapeHtml(formatDateForInvoice(draft.invoiceDate))}</span>
          ${isEstimate ? "" : `<strong>Due:</strong><span>${escapeHtml(formatDateForInvoice(draft.dueDate) || draft.terms || "Due upon receipt")}</span>`}
        </div>
      </div>
    </section>
    <div class="invoice-table" role="table" aria-label="${isEstimate ? "Estimate" : "Invoice"} items">${columns}${rows || `<div class="room-heading center">No products selected</div>`}</div>
    <section class="summary">
      ${draft.showDesignerDiscount && discount.incomplete === 0 ? `<div class="summary-row"><span>Full retail price:</span><span>${formatMoney(discount.retail)}</span></div>
      <div class="summary-row"><span>Designer discount:</span><span>${formatMoney(discount.discount === 0 ? 0 : -discount.discount)}</span></div>` : ""}
      <div class="summary-row"><span>Subtotal:</span><span>${formatMoney(totals.subtotal)}</span></div>
      <div class="summary-row"><span>Shipping:</span><span>${formatMoney(totals.shipping)}</span></div>
      ${totals.serviceFees.map((fee) => `<div class="summary-row"><span>${escapeHtml(fee.name)}</span><span>${formatMoney(fee.amount)}</span></div>`).join("")}
      <div class="summary-row"><span>Tax:</span><span>${formatMoney(totals.tax)}</span></div>
      <div class="summary-row"><strong>${isEstimate ? "Estimated Total:" : "Total:"}</strong><strong class="total">${formatMoney(totals.total)}</strong></div>
      ${isEstimate ? `<p class="muted">Estimate only. No payment is due.</p>` : `<div class="summary-row"><span>Paid:</span><span>${totals.paid ? formatMoney(totals.paid) : ""}</span></div>
      <div class="summary-row"><strong>Balance:</strong><strong>${formatMoney(totals.balance)}</strong></div>
      <div class="pay">
        <div>${draft.stripeLink ? `<a href="${escapeHtml(draft.stripeLink)}">CLICK HERE TO PAY</a>` : "CLICK HERE TO PAY"}</div>
        <div>${formatMoney(totals.balance)}</div>
      </div>`}
    </section>
    ${notes ? `<section class="notes"><strong>Notes:</strong><br>${escapeHtml(notes).replaceAll("\n", "<br>")}</section>` : ""}
  </main>
</body>
</html>`;
}

function productLineSubtitle(line: ProductInvoiceLine, showVendorNames: boolean) {
  return line.subtitleOverride
    ?? [line.room.trim(), showVendorNames ? line.vendor : "", line.finish].filter(Boolean).join(" - ");
}

function safeProductLink(value: string) {
  try {
    const url = new URL(value.trim());
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    // Missing or malformed product URLs leave the title as plain text.
  }
  return null;
}

function invoiceThumbnailUrl(url: string) {
  return supabaseImageTransformUrl(url, {
    width: 240,
    height: 240,
    quality: 65,
    resize: "contain",
  });
}

function htmlDataUrl(html: string) {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatDateForInvoice(value: string) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${Number(month)}/${Number(day)}/${year}`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
