// Downloads and conversions can use every processor core for minutes. The live stream must not wait for them, so they
// run at a lower priority: they still get whatever is left over.
import type { ChildProcess } from 'node:child_process';
import { constants, setPriority } from 'node:os';

export const yieldToStream = <T extends ChildProcess>(child: T): T => {
  try {
    if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* gone already, or not allowed here: it runs at the normal priority */
  }
  return child;
};
