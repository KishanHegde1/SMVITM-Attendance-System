import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowUpRight, GraduationCap, X } from 'lucide-react';
export function InstitutionLogo() {
  return (
    <img className="institution-logo" src="/smvitm-logo.png" alt="" width={166} height={185} />
  );
}
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <InstitutionLogo />
      </span>
      <span>
        SMVITM
        <small>YOUR CAMPUS, CONNECTED</small>
      </span>
    </div>
  );
}
export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: string }) {
  return (
    <span className={`badge ${tone}`}>
      <span className="badge-dot" />
      {children}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <Badge
      tone={
        ['Present', 'Approved', 'Accepted', 'Active'].includes(value)
          ? 'green'
          : ['Rejected', 'Declined', 'Absent'].includes(value)
            ? 'red'
            : ['Pending', 'Late', 'Review pending', 'Returned'].includes(value)
              ? 'amber'
              : 'gray'
      }
    >
      {value}
    </Badge>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <GraduationCap size={32} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export function TextLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="text-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={15} />
    </button>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="modal-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="panel-heading">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
