import { useEffect, useState } from 'react';
import { fetchLabMethodDetail, type LabMethodDetail } from '../../api/methodology';
import { methodColor, splitParagraphs } from '../../lib/methodology';
import { Accordion } from '../Accordion';
import { ArrowLeft } from '../icons';
import { MethodDot, StatusBadge } from './LabPrimitives';

export function MethodDetailView({
  methodId,
  onBack,
}: {
  methodId: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = useState<LabMethodDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
    fetchLabMethodDetail(methodId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load method details.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [methodId]);

  const backLink = (
    <a
      className="sb-lab-back"
      href="/methodology"
      onClick={(e) => {
        e.preventDefault();
        onBack();
      }}
    >
      <ArrowLeft size={15} />
      All methods
    </a>
  );

  if (error) {
    return (
      <>
        {backLink}
        <div className="sb-card sb-lab-card sb-lab-section-gap">
          <div className="sb-lab-err">{error}</div>
        </div>
      </>
    );
  }

  if (!detail) {
    return (
      <>
        {backLink}
        <div className="sb-lab-state">Loading method details…</div>
      </>
    );
  }

  const paragraphs = splitParagraphs(detail.description);
  const accordionItems = [
    ...(detail.code
      ? [
          {
            q: 'Code',
            a: <pre className="sb-lab-code">{detail.code}</pre>,
          },
        ]
      : []),
    ...(detail.log
      ? [
          {
            q: 'Run log',
            a: <pre className="sb-lab-code">{detail.log}</pre>,
          },
        ]
      : []),
  ];

  return (
    <>
      {backLink}

      <div className="sb-lab-runhead">
        <div>
          <h1 className="sb-h1 sb-lab-detail-title">
            <MethodDot color={methodColor(detail.color)} large />
            <span>{detail.name}</span>
          </h1>
          <div className="sb-lab-meta">
            <StatusBadge status={detail.status} />
            {detail.builtin && <span className="sb-lab-chip">built-in</span>}
            {detail.submitted && (
              <span className="sb-lab-chip">{detail.submitted.replace('T', ' ')}</span>
            )}
            {detail.elapsed_s != null && (
              <span className="sb-lab-chip">{detail.elapsed_s} s for all zones</span>
            )}
          </div>
          <div className="sb-lab-muted sb-lab-mono sb-lab-sha">
            {detail.id}
            {detail.sha256 ? ` · sha ${detail.sha256}` : ''}
          </div>
        </div>
      </div>

      {detail.traceback && (
        <div className="sb-card sb-lab-card sb-lab-section-gap">
          <h2 className="sb-h4 sb-lab-critical">
            The method failed{detail.progress?.zone ? ` on ${detail.progress.zone}` : ''}
          </h2>
          <pre className="sb-lab-code">{detail.traceback}</pre>
        </div>
      )}

      <div className="sb-card sb-lab-card sb-lab-section-gap sb-lab-how">
        <h2 className="sb-h4 sb-lab-card-title">How it works</h2>
        {detail.method && <div className="sb-lab-how-lede">{detail.method}</div>}

        {paragraphs.length > 0 ? (
          <div className="sb-lab-desc">
            {paragraphs.map((text, i) => (
              <p key={i}>{text}</p>
            ))}
          </div>
        ) : (
          <div className="sb-lab-hint">No DESCRIPTION text in this method&apos;s code.</div>
        )}

        {detail.analysis?.warnings && detail.analysis.warnings.length > 0 && (
          <div className="sb-lab-warn">
            {detail.analysis.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}

        {accordionItems.length > 0 && (
          <div className="sb-lab-detail-acc">
            <Accordion variant="lab" defaultOpen={0} items={accordionItems} />
          </div>
        )}
      </div>
    </>
  );
}
