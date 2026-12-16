import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ConfirmDialogProvider, useConfirm } from './ConfirmDialogProvider';

function TestConsumer({ onResult }: { onResult: (res: boolean | string) => void }) {
  const { confirm, showAlert } = useConfirm();

  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const ok = await confirm({
            title: 'Delete Plan',
            message: 'Are you sure you want to archive Free Plan?',
            confirmLabel: 'Delete',
            tone: 'danger',
          });
          onResult(ok);
        }}
      >
        Trigger Confirm
      </button>
      <button
        type="button"
        onClick={async () => {
          await showAlert({
            title: 'Notice',
            message: 'OWNER role is locked.',
            tone: 'info',
          });
          onResult('alert-closed');
        }}
      >
        Trigger Alert
      </button>
    </div>
  );
}

describe('ConfirmDialogProvider', () => {
  it('renders a centered confirmation dialog and resolves true on confirm', async () => {
    const results: Array<boolean | string> = [];
    render(
      <ConfirmDialogProvider>
        <TestConsumer onResult={(v) => results.push(v)} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Confirm' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('flex');
    expect(dialog.className).toContain('items-center');
    expect(dialog.className).toContain('justify-center');
    expect(screen.getByText('Delete Plan')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(results).toEqual([true]));
  });

  it('closes with false when Escape is pressed and resolves showAlert cleanly', async () => {
    const results: Array<boolean | string> = [];
    render(
      <ConfirmDialogProvider>
        <TestConsumer onResult={(v) => results.push(v)} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Confirm' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(results).toEqual([false]));

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Alert' }));
    expect(screen.getByText('OWNER role is locked.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(results).toEqual([false, 'alert-closed']));
  });
});
