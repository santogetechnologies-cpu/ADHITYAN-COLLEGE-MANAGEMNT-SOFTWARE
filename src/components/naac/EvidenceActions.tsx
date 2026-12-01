import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Download, Eye, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { naacService } from '@/services/naacService';
import { useNAAC, type NAACDocument } from '@/context/NAACContext';
import { useToast } from '@/hooks/use-toast';
import { askConfirm } from '@/lib/dialogs';

/** View / download / replace / edit / delete actions for one evidence file. */
export function EvidenceActions({
  doc,
  onEditMeta,
}: {
  doc: NAACDocument;
  onEditMeta?: (doc: NAACDocument) => void;
}) {
  const { reload, canEdit, canUpload } = useNAAC();
  const { toast } = useToast();
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replacing, setReplacing] = useState(false);

  const open = async (download: boolean) => {
    if (!doc.fileUrl) {
      return toast({
        title: 'No file stored for this record',
        description: 'It was saved before file upload was supported.',
        variant: 'destructive',
      });
    }
    try {
      const url = await naacService.signedUrl(doc.fileUrl, download ? doc.filename : undefined);
      window.open(url, '_blank', 'noopener');
    } catch (e: any) {
      toast({ title: 'Could not open the file', description: e.message, variant: 'destructive' });
    }
  };

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReplacing(true);
    try {
      await naacService.replaceEvidence(doc.id, doc.fileUrl, doc.criterionNumber, file);
      toast({ title: 'File replaced', description: `${file.name} is now linked to ${doc.metricCode}.` });
      await reload();
    } catch (err: any) {
      toast({ title: 'Replace failed', description: err.message, variant: 'destructive' });
    } finally {
      setReplacing(false);
    }
  };

  const remove = async () => {
    if (
      !(await askConfirm(`Delete "${doc.title}"? The file will be removed permanently.`, {
        title: 'Delete document',
        confirmLabel: 'Delete',
        destructive: true,
      }))
    ) {
      return;
    }
    try {
      await naacService.deleteEvidence(doc.id, doc.fileUrl);
      toast({ title: 'Document deleted' });
      await reload();
    } catch (e: any) {
      toast({ title: 'Not deleted', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <div className="flex items-center space-x-1">
      <input
        ref={replaceInputRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
        onChange={handleReplace}
      />
      <Button variant="ghost" size="sm" title="Preview" onClick={() => open(false)}>
        <Eye className="w-4 h-4" />
      </Button>
      <Button variant="ghost" size="sm" title="Download" onClick={() => open(true)}>
        <Download className="w-4 h-4" />
      </Button>
      {canUpload && (
        <Button
          variant="ghost"
          size="sm"
          title="Replace file"
          disabled={replacing}
          onClick={() => replaceInputRef.current?.click()}
        >
          <RefreshCw className={`w-4 h-4 ${replacing ? 'animate-spin' : ''}`} />
        </Button>
      )}
      {onEditMeta && canUpload && (
        <Button variant="ghost" size="sm" title="Edit metadata" onClick={() => onEditMeta(doc)}>
          <Pencil className="w-4 h-4" />
        </Button>
      )}
      {canEdit && (
        <Button variant="ghost" size="sm" title="Delete" onClick={remove}>
          <Trash2 className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
}
