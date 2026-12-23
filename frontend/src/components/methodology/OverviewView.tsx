import { ArrowLeft } from '../icons';

export function OverviewView({ onBack }: { onBack: () => void }) {
  return (
    <div className="sb-lab-overview-page">
      <a
        className="sb-lab-btn sb-lab-btn-back"
        href="/methodology"
        onClick={(e) => {
          e.preventDefault();
          onBack();
        }}
      >
        <ArrowLeft size={15} />
        Back
      </a>
      <div className="sb-lab-overview-empty">
        <div className="sb-lab-soon-text">In preparation</div>
        <div className="sb-lab-soon-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  );
}
