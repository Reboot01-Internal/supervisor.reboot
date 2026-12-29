import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Columns3, UserRoundPlus, X } from "lucide-react";
import "./ProfileDialog.css";

type Props = {
  board?: boolean;
  wide?: boolean;
  supervisor: string;
  busy: boolean;
  close: () => void;
  children: ReactNode;
  submit: ReactNode;
};

export default function ProfileDialog({board, wide, supervisor, busy, close, children, submit}: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const Icon = board ? Columns3 : UserRoundPlus;
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLInputElement>("[data-initial]")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  return createPortal(
    <div className="pf-overlay" onClick={e => {if (!busy && e.target === e.currentTarget) close()}}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="pf-dialog-title"
        className="pf-dialog" data-wide={wide}
        onKeyDown={e => {
          if (!e.currentTarget.contains(e.target as Node)) return;
          if (e.key === "Escape" && !busy) close();
          if (e.key !== "Tab") return;
          const focusable = e.currentTarget.querySelectorAll<HTMLElement>("button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex='0']");
          const first = focusable[0], last = focusable[focusable.length-1];
          if (e.target === (e.shiftKey ? first : last)) {
            e.preventDefault();
            (e.shiftKey ? last : first)?.focus();
          }
        }}>
        <header>
          <Icon size={24}/>
          <div>
            <h2 id="pf-dialog-title">{board ? "Create " : "Add "}<span>{board ? "board" : "talents"}
              <svg viewBox="0 0 180 14" preserveAspectRatio="none" aria-hidden="true"><path d="M3 11 Q78 0 177 5 Q126 5 97 11"/></svg>
            </span></h2>
            <p>{board ? "Supervisor" : "Assign to"} · {supervisor}</p>
          </div>
          <button type="button" aria-label="Close" disabled={busy} onClick={close}><X size={18}/></button>
        </header>
        <div className="pf-body">{children}</div>
        <footer>
          <button type="button" onClick={close} disabled={busy}>Cancel</button>
          {submit}
        </footer>
      </div>
    </div>, document.body
  );
}
