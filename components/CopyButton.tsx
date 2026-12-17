import React, { useEffect, useRef, useState } from 'react';
import { HiCheck, HiExclamationTriangle } from 'react-icons/hi2';
import { button } from './ui';

/** How long the button shows what happened before it goes back to its label. */
export const COPY_FEEDBACK_MS = 2000;

interface Props {
  text: string;
  label: string;
  /** What a screen reader hears after a successful copy. */
  done: string;
  tone?: 'secondary' | 'quiet';
  title?: string;
}

/** Copies `text` and says so on the button itself for a moment. */
const CopyButton: React.FC<Props> = ({ text, label, done, tone = 'secondary', title }) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (next: 'copied' | 'failed') => {
    window.clearTimeout(timer.current);
    setState(next);
    timer.current = window.setTimeout(() => setState('idle'), COPY_FEEDBACK_MS);
  };
  const copy = () => {
    // Browsers offer no clipboard at all on a plain http address other than localhost.
    if (!navigator.clipboard) return show('failed');
    navigator.clipboard.writeText(text).then(
      () => show('copied'),
      () => show('failed'),
    );
  };

  // The three faces share one grid cell, so the button keeps its width while they swap.
  const face = (on: boolean) =>
    `col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5 transition duration-300 motion-reduce:transition-none ${
      on ? 'opacity-100 scale-100' : 'opacity-0 scale-75 invisible'
    }`;

  return (
    <>
      <button
        type="button"
        title={title}
        onClick={copy}
        className={`${button(tone)} ${state === 'copied' ? '!bg-emerald-500/20 !text-emerald-300' : ''} ${
          state === 'failed' ? '!bg-red-500/15 !text-red-300' : ''
        }`}
      >
        <span className="grid">
          <span aria-hidden={state !== 'idle'} className={face(state === 'idle')}>
            {label}
          </span>
          <span aria-hidden={state !== 'copied'} className={face(state === 'copied')}>
            <HiCheck aria-hidden="true" className="w-3.5 h-3.5" /> Copied
          </span>
          <span aria-hidden={state !== 'failed'} className={face(state === 'failed')}>
            <HiExclamationTriangle aria-hidden="true" className="w-3.5 h-3.5" /> Not copied
          </span>
        </span>
      </button>
      <span role="status" className="sr-only">
        {state === 'copied' ? done : state === 'failed' ? 'Could not copy. Select the link and copy it by hand.' : ''}
      </span>
    </>
  );
};

export default CopyButton;
