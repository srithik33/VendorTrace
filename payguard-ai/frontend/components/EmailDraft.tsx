"use client";

import { useEffect, useRef, useState } from "react";
import type { EmailDraft as EmailDraftType, Followup } from "@/lib/types";
import { formatDateTime } from "@/lib/format";
import {
  Check,
  ChevronDown,
  Clock,
  Copy,
  Mail,
  Quote,
  Send,
  ShieldCheck,
  Sparkles,
} from "./icons";

interface EmailDraftProps {
  email: EmailDraftType;
  followup: Followup | null;
  requiresApproval: boolean;
  approved: boolean;
  held: boolean;
  autoPilot: boolean;
  onApprove: () => void;
  onHold: () => void;
}

function fallbackCopy(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export default function EmailDraft({
  email,
  followup,
  requiresApproval,
  approved,
  held,
  autoPilot,
  onApprove,
  onHold,
}: EmailDraftProps) {
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function handleCopy() {
    const text = `To: ${email.to}\nSubject: ${email.subject}\n\n${email.body}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = fallbackCopy(text);
    }
    setCopied(ok);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1900);
  }

  let statusLabel = "Draft · awaiting your approval";
  let statusClass = "border-amber-200 bg-amber-50 text-amber-800";
  let StatusIcon = Clock;
  if (approved) {
    statusLabel = "Approved & dispatched";
    statusClass = "border-brand-200 bg-brand-50 text-brand-800";
    StatusIcon = Send;
  } else if (held) {
    statusLabel = "Kept as draft";
    statusClass = "border-stone-200 bg-stone-100 text-stone-700";
    StatusIcon = ShieldCheck;
  } else if (email.dispatched) {
    statusLabel = "Dispatched · Auto-Pilot";
    statusClass = "border-brand-200 bg-brand-50 text-brand-800";
    StatusIcon = Sparkles;
  }

  const showDecision = requiresApproval && !approved;
  const followupScheduled = followup?.status === "scheduled" || approved;

  return (
    <section className="card overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-stone-50/70 sm:px-5"
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-800">
          <Mail className="h-4 w-4" />
          {email.dispatched && (
            <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-brand-700 text-white">
              <Check className="h-2 w-2" />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="eyebrow">Vendor communication</div>
          <h2 className="font-display text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            Dispute email
          </h2>
        </div>
        <span className={`chip hidden sm:inline-flex ${statusClass}`}>
          <StatusIcon className="h-3 w-3" />
          {statusLabel}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      <div className="flex px-4 pb-3 sm:hidden sm:px-5">
        <span className={`chip ${statusClass}`}>
          <StatusIcon className="h-3 w-3" />
          {statusLabel}
        </span>
      </div>

      {open && (
        <div className="animate-fade-in border-t border-stone-200/80 px-4 pb-4 pt-3.5 sm:px-5">
          {/* Envelope */}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50/70">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-stone-200/80 px-3.5 py-2.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                To
              </span>
              <span className="text-[12.5px] font-medium text-stone-800">{email.to}</span>
              <button
                type="button"
                onClick={handleCopy}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 transition-colors hover:border-brand-300 hover:text-brand-800"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-brand-700" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy email
                  </>
                )}
              </button>
            </div>
            <div className="px-3.5 py-2.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                Subject
              </div>
              <div className="mt-0.5 font-display text-[15.5px] font-semibold leading-snug text-ink">
                {email.subject}
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="scroll-slim mt-3 max-h-[360px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-white px-4 py-3.5 text-[13px] leading-relaxed text-stone-700">
            {email.body}
          </div>

          {/* Cited dates */}
          {email.cited_dates.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone-400">
                <Quote className="h-3 w-3" /> Cites
              </span>
              {email.cited_dates.map((date) => (
                <span
                  key={date}
                  className="chip border-stone-200 bg-stone-50 font-mono text-[10.5px] text-stone-600"
                >
                  {date}
                </span>
              ))}
            </div>
          )}

          {/* Follow-up timer */}
          {followup && (
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-[12px] text-stone-600">
              <Clock className="h-3.5 w-3.5 text-stone-400" />
              <span>
                {followup.hours}h escalation follow-up{" "}
                <span
                  className={`font-medium ${
                    followupScheduled ? "text-brand-800" : "text-amber-800"
                  }`}
                >
                  {followupScheduled ? "scheduled" : "queued"}
                </span>
              </span>
              <span className="ml-auto font-mono text-[11px] text-stone-500">
                due {formatDateTime(followup.due_at)}
              </span>
            </div>
          )}

          {/* Human-in-the-loop actions */}
          {showDecision && (
            <div className="mt-3.5 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-amber-200 bg-white text-amber-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
                <div className="text-[12px] leading-relaxed text-stone-700">
                  <span className="font-semibold text-stone-900">
                    Approve Before Sending is on.
                  </span>{" "}
                  The invoice is already held and the 72h timer is queued, but nothing goes to the
                  vendor until you approve this draft.
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onApprove} className="btn-primary px-3 py-1.5 text-[12.5px]">
                  <Send className="h-3.5 w-3.5" />
                  {held ? "Dispatch anyway" : "Approve & dispatch"}
                </button>
                {!held && (
                  <button type="button" onClick={onHold} className="btn-ghost px-3 py-1.5 text-[12.5px]">
                    Keep as draft
                  </button>
                )}
                {held && (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-stone-500">
                    <Clock className="h-3.5 w-3.5" /> Kept as draft — nothing sent.
                  </span>
                )}
              </div>
            </div>
          )}

          {approved && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-3 text-[12px] leading-relaxed text-brand-900">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span>
                <span className="font-semibold">Approved by you.</span> The dispute email is marked
                dispatched and the 72h escalation timer is now scheduled. In this demo build the
                send is simulated — no SMTP or mail API leaves the app.
              </span>
            </div>
          )}

          {!showDecision && email.dispatched && autoPilot && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-brand-200/80 bg-brand-50/60 px-3.5 py-3 text-[12px] leading-relaxed text-brand-900">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span>
                <span className="font-semibold">Auto-Pilot run.</span> PayGuard held the invoice,
                dispatched this dispute email and armed a 72-hour escalation timer without waiting
                for a human. Sending is simulated in this demo build.
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
