import { Badge } from '../../../components/ui/Badge';
import { useCopy } from '../../../hooks/use-copy';
import { runOrder } from '../chat-models';

/** The order a question tries the models in, to read only (SCR-42). */
export function ChatModelOrder({ modelId }: { modelId: string }) {
  const t = useCopy().aiAdmin;
  const note = {
    primary: t.orderPrimary,
    backup: t.orderBackup,
    lastResort: t.orderLastResort,
  };
  return (
    <section
      aria-label={t.orderTitle}
      className="rounded-md bg-page-alt p-3 text-sm"
    >
      <h2 className="m-0 text-xs font-medium text-muted">{t.orderTitle}</h2>
      <ol className="m-0 mt-2 grid list-none gap-1.5 p-0">
        {runOrder(modelId).map((step, index) => (
          <li key={step.role} className="flex flex-wrap items-center gap-2">
            <span className="text-muted">{index + 1}.</span>
            <span className="font-medium text-fg">{step.name}</span>
            <Badge tone={step.role === 'lastResort' ? 'neutral' : 'info'}>
              {step.role === 'lastResort' ? t.orderFree : t.orderPaid}
            </Badge>
            <span className="text-xs text-muted">{note[step.role]}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
