import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { z } from 'zod';
import { isLang, type Lang } from '@/lib/i18n-routes';
import { AUDIT } from '@/data/audit';
import { sendLead } from '@/lib/lead';
import { trackFormStart, trackFormSubmission } from '@/lib/analytics';
import { TELEGRAM } from '@/lib/contacts';

interface AuditFormProps {
  lang?: Lang;
}

const buildSchema = (messages: { site: string; name: string; contact: string; noteMax: string }) =>
  z.object({
    site: z.string().trim().min(3, { message: messages.site }).max(300),
    name: z.string().trim().min(2, { message: messages.name }).max(100),
    contact: z
      .string()
      .trim()
      .min(5, { message: messages.contact })
      .max(120)
      .regex(/^[\d\s+\-()@a-zA-Z._]+$/, { message: messages.contact }),
    note: z.string().trim().max(1000, { message: messages.noteMax }),
  });

export const AuditForm = ({ lang: langProp }: AuditFormProps) => {
  const { i18n } = useTranslation();
  const lang: Lang = langProp ?? (isLang(i18n.language?.slice(0, 2)) ? (i18n.language.slice(0, 2) as Lang) : 'uk');
  const c = AUDIT[lang];

  const schema = useMemo(
    () =>
      buildSchema({
        site: c.siteLabel,
        name: c.nameLabel,
        contact: c.contactLabel,
        noteMax: c.noteLabel,
      }),
    [c],
  );

  const lockRef = useRef(false);
  const startedRef = useRef(false);
  const [form, setForm] = useState({ site: '', name: '', contact: '', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  const change = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!startedRef.current) {
      startedRef.current = true;
      trackFormStart('audit');
    }

    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    if (error) setError('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;

    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.errors.forEach((err) => {
        if (err.path[0]) next[err.path[0].toString()] = err.message;
      });
      setErrors(next);
      return;
    }

    lockRef.current = true;
    setState('sending');
    setError('');

    const message = [
      'Заявка на безкоштовний розбір сайту',
      `Сайт: ${form.site}`,
      `Контакт: ${form.contact}`,
      form.note ? `Коментар: ${form.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await sendLead({
      name: form.name,
      phone: form.contact,
      message,
      lang,
    });

    lockRef.current = false;

    if (!result.ok) {
      setState('idle');
      setError(
        result.reason === 'rate_limit'
          ? c.errorRate
          : result.reason === 'parse'
            ? c.errorParse
            : c.errorGeneric,
      );
      return;
    }

    trackFormSubmission();
    setState('sent');
    setForm({ site: '', name: '', contact: '', note: '' });
  };

  if (state === 'sent') {
    return (
      <div className="rounded-xl border border-primary/30 bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Check className="h-6 w-6 text-primary" aria-hidden="true" />
        </div>
        <p className="mb-2 text-lg font-semibold text-foreground">{c.success}</p>
        <p className="text-muted-foreground">{c.successNote}</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-sm md:p-8">
      <h2 className="mb-1 text-xl font-semibold text-foreground md:text-2xl">{c.formTitle}</h2>
      <p className="mb-6 text-sm text-muted-foreground">{c.formNote}</p>

      {error && (
        <Alert className="mb-5 border-destructive/40 bg-destructive/10">
          <AlertDescription className="text-sm text-destructive">
            {error}{' '}
            <a
              href={TELEGRAM}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-4"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Telegram
            </a>
          </AlertDescription>
        </Alert>
      )}

      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="audit-site" className="mb-1.5 block text-sm font-medium text-foreground">
            {c.siteLabel}
          </label>
          <Input
            id="audit-site"
            name="site"
            value={form.site}
            onChange={change}
            placeholder={c.sitePlaceholder}
            inputMode="url"
            autoComplete="url"
            className="h-11 bg-card text-base text-foreground"
          />
          {errors.site && <p className="mt-1 text-sm text-destructive">{errors.site}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="audit-name" className="mb-1.5 block text-sm font-medium text-foreground">
              {c.nameLabel}
            </label>
            <Input
              id="audit-name"
              name="name"
              value={form.name}
              onChange={change}
              placeholder={c.namePlaceholder}
              autoComplete="name"
              className="h-11 bg-card text-base text-foreground"
            />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="audit-contact" className="mb-1.5 block text-sm font-medium text-foreground">
              {c.contactLabel}
            </label>
            <Input
              id="audit-contact"
              name="contact"
              value={form.contact}
              onChange={change}
              placeholder={c.contactPlaceholder}
              autoComplete="tel"
              className="h-11 bg-card text-base text-foreground"
            />
            {errors.contact ? (
              <p className="mt-1 text-sm text-destructive">{errors.contact}</p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">{c.contactHint}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="audit-note" className="mb-1.5 block text-sm font-medium text-foreground">
            {c.noteLabel}
          </label>
          <Textarea
            id="audit-note"
            name="note"
            value={form.note}
            onChange={change}
            placeholder={c.notePlaceholder}
            rows={3}
            className="resize-none bg-card text-base text-foreground"
          />
        </div>

        <Button type="submit" className="h-12 w-full text-base" disabled={state === 'sending'}>
          {state === 'sending' ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              {c.submitting}
            </>
          ) : (
            c.submit
          )}
        </Button>
      </form>
    </div>
  );
};

export default AuditForm;
