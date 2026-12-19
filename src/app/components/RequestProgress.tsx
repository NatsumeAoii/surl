import { useRequestProgress } from '../hooks/useRequestProgress.ts';

export function RequestProgress({ active, timeoutMs }: { active: boolean; timeoutMs: number }) {
    const progress = useRequestProgress(active, timeoutMs);

    if (!active) return null;

    return (
        <div className="request-progress" role="status" aria-live="polite">
            <div className="request-progress__header">
                <span>{progress.label}</span>
                <strong>{progress.percent}%</strong>
            </div>
            <div
                className="request-progress__bar"
                role="progressbar"
                aria-label="Shortener request progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.percent}
            >
                <span
                    className="request-progress__bar-fill"
                    style={{ transform: `scaleX(${progress.percent / 100})` }}
                />
            </div>
            <p>{progress.detail}</p>
        </div>
    );
}
