import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { isOffered } from '../../features/ai-admin/chat-models';
import { AiConfigurationDialog } from '../../features/ai-admin/components/AiConfigurationDialog';
import { AiKeyStatusCard } from '../../features/ai-admin/components/AiKeyStatusCard';
import { ChatModelOrder } from '../../features/ai-admin/components/ChatModelOrder';
import { useAiConfigurations } from '../../features/ai-admin/hooks/use-ai-admin';
import { useCopy } from '../../hooks/use-copy';
import { useToast } from '../../hooks/use-toast';
import { formatCopy } from '../../i18n/copy';
import { errorText } from '../../i18n/messages';
import type { AiConfiguration } from '../../types/domain';
import { formatInstantLocal } from '../../utils/instant-format';

/**
 * SCR-42 AI Configuration (SRS 3.11.7, UC-50): the state of the AI keys,
 * then the one configuration the AI chat runs on: which paid model answers
 * first, the generation settings, the disclaimer and the system prompt.
 * Updating it applies at once; the backend keeps each earlier version and
 * audits the change (BR-57), but the page shows only the active one. The
 * news summaries have their own settings on the server. No Figma frame:
 * the layout follows SCR-41.
 */
export function AdminAiConfigPage() {
  const copy = useCopy();
  const t = copy.aiAdmin;
  const { show } = useToast();
  const versions = useAiConfigurations();
  const [editing, setEditing] = useState(false);
  const active = versions.data?.find((version) => version.active) ?? null;

  let body;
  if (versions.isPending) {
    body = <Skeleton className="h-40 w-full" />;
  } else if (versions.isError) {
    body = (
      <ErrorState
        message={errorText(copy, versions.error)}
        onRetry={() => void versions.refetch()}
        variant="inline"
      />
    );
  } else if (!active) {
    body = <p className="m-0 text-sm text-muted">{t.noActive}</p>;
  } else {
    body = <ActiveConfiguration configuration={active} />;
  }

  return (
    <div className="w-full">
      <PageHeader size="sm" title={t.title} description={t.subtitle} />
      <div className="mb-4">
        <AiKeyStatusCard />
      </div>
      <section
        aria-labelledby="ai-chat-config-title"
        className="rounded-xl border border-line bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="grid gap-0.5">
            <h2
              id="ai-chat-config-title"
              className="m-0 text-base font-semibold"
            >
              {t.currentTitle}
            </h2>
            {active && (
              <p className="m-0 text-xs text-muted">
                {formatCopy(t.updatedAt, {
                  time: formatInstantLocal(active.updatedAt),
                })}
              </p>
            )}
          </div>
          <Button
            size="sm"
            disabled={versions.isPending || versions.isError}
            onClick={() => setEditing(true)}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            {t.update}
          </Button>
        </div>
        <div className="p-5">{body}</div>
      </section>
      {editing && (
        <AiConfigurationDialog
          open
          base={active}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            show({ tone: 'success', message: t.updated });
          }}
        />
      )}
    </div>
  );
}

/** What the AI chat runs on now. */
function ActiveConfiguration({
  configuration,
}: {
  configuration: AiConfiguration;
}) {
  const t = useCopy().aiAdmin;
  return (
    <div className="grid gap-4">
      {!isOffered(configuration.modelName) && (
        <p role="status" className="m-0 text-sm text-warning">
          {t.notOffered}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <ChatModelOrder modelId={configuration.modelName} />
        <dl className="m-0 grid content-start gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">{t.colTemperature}</dt>
            <dd className="m-0 mt-1 font-medium text-fg">
              {configuration.temperature}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t.colTokens}</dt>
            <dd className="m-0 mt-1 font-medium text-fg">
              {configuration.maxOutputTokens}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">{t.disclaimerField}</dt>
            <dd className="m-0 mt-1 text-fg">{configuration.disclaimer}</dd>
          </div>
        </dl>
      </div>
      <details className="rounded-md border border-line">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-fg">
          {t.showPrompt}
        </summary>
        <p className="m-0 max-h-80 overflow-y-auto whitespace-pre-wrap border-t border-line bg-page-alt p-3 font-mono text-xs text-fg">
          {configuration.systemPrompt}
        </p>
      </details>
    </div>
  );
}
