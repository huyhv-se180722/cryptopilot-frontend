import { useId, type ComponentPropsWithRef } from 'react';
import {
  fieldControlClass,
  fieldErrorClass,
  fieldFilterInputClass,
  fieldFilterLabelClass,
  fieldHintClass,
  fieldInlineBoxClass,
  fieldInlineControlClass,
  fieldInlineLabelClass,
  fieldLabelClass,
} from './field-styles';

type Props = ComponentPropsWithRef<'input'> & {
  label: string;
  error?: string | undefined;
  hint?: string;
  /** The label inside the box at the left, the value at the right. */
  inline?: boolean;
  /** A filter of a list: the label outside at the left, a compact box. */
  filter?: boolean;
};

export function Input({
  label,
  error,
  hint,
  inline = false,
  filter = false,
  id,
  className,
  ...props
}: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const description =
    [
      props['aria-describedby'],
      hint ? inputId + '-hint' : undefined,
      error ? inputId + '-error' : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const input = (
    <input
      {...props}
      id={inputId}
      className={
        filter
          ? fieldFilterInputClass
          : inline
            ? fieldInlineControlClass
            : fieldControlClass
      }
      aria-invalid={error ? true : props['aria-invalid']}
      aria-describedby={description}
    />
  );
  return (
    <div className={className}>
      {filter ? (
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor={inputId} className={fieldFilterLabelClass}>
            {label}
          </label>
          {input}
        </div>
      ) : inline ? (
        // The whole box is the field: a press on its padding, the gap or the
        // space around the label focuses the input, as the label does. Only
        // the input and the label took a click before, so a first click there
        // left the field unfocused and the price typed after it was lost.
        <div
          className={fieldInlineBoxClass}
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            document.getElementById(inputId)?.focus();
          }}
        >
          <label htmlFor={inputId} className={fieldInlineLabelClass}>
            {label}
          </label>
          {input}
        </div>
      ) : (
        <>
          <label htmlFor={inputId} className={fieldLabelClass}>
            {label}
          </label>
          {input}
        </>
      )}
      {hint && !error && (
        <span className={fieldHintClass} id={inputId + '-hint'}>
          {hint}
        </span>
      )}
      {error && (
        <span className={fieldErrorClass} id={inputId + '-error'}>
          {error}
        </span>
      )}
    </div>
  );
}
