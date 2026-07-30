import { AlertTriangle } from 'lucide-react'
import { useConfirmStore } from '@/store/confirm'
import { Button } from '@/components/ui/Button'
import { Notice } from '@/components/ui/Empty'
import { Modal } from '@/components/ui/Modal'

/** Renders whatever `confirm()` has queued. Mounted once at the app root. */
export function ConfirmHost() {
  const request = useConfirmStore((state) => state.request)
  const answer = useConfirmStore((state) => state.answer)

  return (
    <Modal
      // Keying on the request id resets the dialog's internal focus handling
      // when one prompt replaces another.
      key={request?.id ?? 'idle'}
      open={request !== null}
      onClose={() => answer(false)}
      title={request?.title ?? ''}
      description={request?.description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => answer(false)}>
            Cancel
          </Button>
          <Button
            variant={request?.tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => answer(true)}
          >
            {request?.confirmLabel ?? 'Continue'}
          </Button>
        </>
      }
    >
      {(request?.command || request?.warning) && (
        <div className="space-y-3">
          {request.command && (
            <div>
              <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted">
                Command
              </p>
              <code
                data-selectable
                className="block break-all rounded-lg border border-subtle bg-surface-2 px-2.5 py-2 font-mono text-[0.72rem] text-primary"
              >
                {request.command}
              </code>
            </div>
          )}
          {request.warning && (
            <Notice tone="warning" icon={<AlertTriangle />}>
              {request.warning}
            </Notice>
          )}
        </div>
      )}
    </Modal>
  )
}
