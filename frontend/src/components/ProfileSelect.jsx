import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useController } from "react-hook-form";
import { Field } from "./FormControls.jsx";

export default function ProfileSelect({ id, label, name, control, options, placeholder, searchable = true, allowEmpty = true }) {
    const { field, fieldState } = useController({ name, control });
    const [open, setOpen] = useState(false);
    const [above, setAbove] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);
    const optionRefs = useRef([]);
    const input = useRef(null);
    const listId = `${id}-options`;
    const selection = options.find(option => option.value === field.value);
    const term = query.trim().toLowerCase();
    const matches = options.filter(option => `${option.label} ${option.value}`.toLowerCase().includes(term));
    const items = allowEmpty && !term ? [{ value: "", label: "No preference" }, ...matches] : matches;

    useEffect(() => {
        if (open) optionRefs.current[active]?.scrollIntoView({ block: "nearest", container: "nearest" });
    }, [active, open]);

    function expand(last = false) {
        const bounds = input.current.getBoundingClientRect();
        setAbove(window.innerHeight - bounds.bottom < 250 && bounds.top > window.innerHeight - bounds.bottom);
        const selected = options.findIndex(option => option.value === field.value);
        setActive(last ? options.length + Number(allowEmpty) - 1 : Math.max(0, selected + Number(allowEmpty)));
        setQuery("");
        setOpen(true);
    }

    function choose(option) {
        field.onChange(option.value);
        setOpen(false);
        setQuery("");
    }

    function handleKey(event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const forward = event.key === "ArrowDown";
            if (!open) expand(!forward);
            else if (items.length) setActive((active + (forward ? 1 : items.length - 1)) % items.length);
        } else if (open && event.key === "Enter") {
            event.preventDefault();
            if (items[active]) choose(items[active]);
        } else if (!searchable && (event.key === " " || event.key === "Enter")) {
            event.preventDefault();
            if (open && items[active]) choose(items[active]);
            else expand();
        } else if (open && event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
            setQuery("");
        }
    }

    return (
        <Field label={label} id={id} error={fieldState.error?.message}>
            {attributes => (
                <div className="profile-select" data-open={open} data-above={above}>
                    <input {...attributes} name={name} ref={element => {
                        input.current = element;
                        field.ref(element);
                    }} autoComplete="off" spellCheck={false} readOnly={!searchable}
                        role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined}
                        aria-autocomplete={searchable ? "list" : "none"}
                        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
                        placeholder={open && searchable ? `Search ${label.toLowerCase()}` : placeholder}
                        value={open && searchable ? query : selection?.label || ""}
                        onClick={() => { if (!open) expand(); }}
                        onKeyDown={handleKey}
                        onChange={event => {
                            if (!open) expand();
                            setQuery(event.target.value);
                            setActive(0);
                        }}
                        onBlur={() => {
                            field.onBlur();
                            setOpen(false);
                            setQuery("");
                        }} />
                    <button type="button" tabIndex={-1} className="profile-select-trigger"
                        aria-label={`${open ? "Close" : "Open"} ${label.toLowerCase()} options`}
                        onPointerDown={event => event.preventDefault()}
                        onClick={() => {
                            input.current.focus();
                            if (open) { setOpen(false); setQuery(""); }
                            else expand();
                        }}>
                        <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    {open && (
                        <div className="profile-select-menu">
                            <ul id={listId} role="listbox" aria-label={label}>
                                {items.map((option, index) => (
                                    <li key={option.value} id={`${listId}-${index}`} role="option"
                                        ref={element => { optionRefs.current[index] = element; }}
                                        aria-selected={option.value === field.value} data-active={index === active}
                                        onPointerDown={event => event.preventDefault()} onClick={() => choose(option)}>
                                        <span>{option.label}</span>
                                        {option.value === field.value && <Check size={15} aria-hidden="true" />}
                                    </li>
                                ))}
                            </ul>
                            {!items.length && <p role="status">No matching options.</p>}
                        </div>
                    )}
                </div>
            )}
        </Field>
    );
}
