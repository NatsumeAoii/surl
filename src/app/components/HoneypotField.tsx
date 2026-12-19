interface HoneypotFieldProps {
    value: string;
    onChange: (value: string) => void;
}

export function HoneypotField({ value, onChange }: HoneypotFieldProps) {
    return (
        <div className="honeypot" aria-hidden="true" tabIndex={-1}>
            <input
                type="text"
                name="website"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
            />
        </div>
    );
}
