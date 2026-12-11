import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BoardFinalFinding } from "@/lib/boardFinalDetails";

export function SelectionDetailsPrompt({ name, findings, children, onFind, onClose }: {
  name: string;
  findings: BoardFinalFinding[];
  children?: ReactNode;
  onFind?: (term: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{name} selection details</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">You can finish these details now or continue choosing products.</p>
        {findings.map((finding) => (
          <div key={finding.title} className="text-sm">
            <strong>{finding.title}</strong>
            <p>{finding.detail}</p>
            {onFind && finding.searchTerm && (
              <Button type="button" size="sm" variant="outline" onClick={() => onFind(finding.searchTerm!)}>
                Search catalog for “{finding.searchTerm}”
              </Button>
            )}
          </div>
        ))}
        {children}
        <Button type="button" onClick={onClose}>Continue</Button>
      </DialogContent>
    </Dialog>
  );
}
