import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import LoginPage from "../pages/LoginPage";
import "./LandingLogin.css";

export default function LandingLogin({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) {
      dialog?.showModal();
      dialog?.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.focus({ preventScroll: true });
    }
    if (!open && dialog?.open) dialog.close();
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [open]);

  return <dialog ref={ref} className="landing-login-dialog flow-login" onCancel={onClose}
    onClick={event => { if (event.target === ref.current) onClose(); }} aria-labelledby="login-heading">
    <div className="flow-login-shell">
      <button type="button" className="flow-login-dismiss" aria-label="Close sign in" onClick={onClose}><X size={18} /></button>
      <section className="flow-login-form">
        <div className="flow-login-brand">TaskFlow<span>.</span></div>
        <svg className="login-plane" viewBox="0 0 150 102" aria-hidden="true">
          <path strokeDasharray="4 6" d="M155 91C66 97 62 52 88 62C118 75 14 102 32 44"/>
          <g strokeWidth="2.4">
            <path fill="white" d="M9 29L76 6L43 65L33 40Z"/>
            <path fill="#cfc3ff" d="M33 40L76 6L25 36L23 57L36 48"/>
          </g>
        </svg>
        <h2 id="login-heading">Welcome back.<br/><em>Find your flow.
          <svg viewBox="0 0 160 20" aria-hidden="true"><path d="M4 15 Q64 -1 156 6 Q99 7 61 16"/></svg>
        </em></h2>
        <p>Sign in with your Reboot account.</p>
        <LoginPage embedded />
      </section>
    </div>
  </dialog>;
}
