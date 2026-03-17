import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { IDLookupModal } from '@/components/dashboard/IDLookupModal';

export default function IDLookup() {
  const [open, setOpen] = useState(true);

  return (
    <div className="h-screen bg-background text-foreground">
      <div className="h-14 flex items-center px-4 border-b border-border bg-card">
        <Link to="/" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to dashboard
        </Link>
      </div>

      <IDLookupModal
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            window.location.assign('/');
          }
        }}
      />
    </div>
  );
}
