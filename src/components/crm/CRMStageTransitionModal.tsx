import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { CRMDeal, CRMStageItem } from '../../types';
import { formatBRL } from '../../utils/crmHelpers';

interface CRMStageTransitionModalProps {
  isOpen: boolean;
  deal: CRMDeal | null;
  targetStage: CRMStageItem | null;
  darkMode: boolean;
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirm: (payload: { lossReason?: string | null; dealValue?: number }) => void;
}

const LOSS_REASON_SUGGESTIONS = [
  'Sem orçamento no momento',
  'Fechou com concorrente',
  'Sem retorno do cliente',
  'Prazo incompatível',
];

export const CRMStageTransitionModal: React.FC<CRMStageTransitionModalProps> = ({
  isOpen,
  deal,
  targetStage,
  darkMode,
  isSubmitting = false,
  onCancel,
  onConfirm,
}) => {
  const [lossReason, setLossReason] = useState('');
  const [dealValueInput, setDealValueInput] = useState('');

  useEffect(() => {
    if (isOpen && deal) {
      setLossReason(deal.lossReason || '');
      setDealValueInput(String(deal.dealValue ?? 0));
    }
  }, [isOpen, deal, targetStage?.id]);

  if (!isOpen || !deal || !targetStage) return null;

  const isWon = targetStage.stageType === 'won';
  const isLost = targetStage.stageType === 'lost';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLost) {
      onConfirm({ lossReason: lossReason.trim() || null });
      return;
    }
    if (isWon) {
      const parsed = parseFloat(dealValueInput.replace(',', '.'));
      onConfirm({
        dealValue: Number.isFinite(parsed) && parsed >= 0 ? parsed : deal.dealValue,
      });
      return;
    }
    onConfirm({});
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${
          darkMode
            ? 'bg-[#202c33] border-[#2f3b43] text-[#e9edef]'
            : 'bg-white border-[#d1d7db] text-[#111b21]'
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isWon ? (
              <CheckCircle2 className="w-5 h-5 text-[#00a884] shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="font-semibold text-sm truncate">
                {isWon ? 'Confirmar ganho da oportunidade' : 'Registrar perda da oportunidade'}
              </h3>
              <p className={`text-xs truncate ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                {deal.title} → {targetStage.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              darkMode ? 'hover:bg-[#374248] text-[#8696a0]' : 'hover:bg-[#f0f2f5] text-[#54656f]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isWon && (
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Valor final fechado (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={dealValueInput}
                onChange={(e) => setDealValueInput(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg text-sm border tabular-nums focus:outline-none focus:border-[#00a884] ${
                  darkMode
                    ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef]'
                    : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21]'
                }`}
              />
              <p className={`text-[11px] mt-1.5 ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                Valor atual cadastrado: {formatBRL(deal.dealValue)}
              </p>
            </div>
          )}

          {isLost && (
            <div className="space-y-2.5">
              <label className="block text-xs font-medium">
                Motivo da perda (opcional)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LOSS_REASON_SUGGESTIONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setLossReason(reason)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                      lossReason === reason
                        ? 'bg-[#00a884]/15 border-[#00a884] text-[#00a884] font-medium'
                        : darkMode
                        ? 'bg-[#111b21] border-[#2f3b43] text-[#aebac1] hover:border-[#3f4d57]'
                        : 'bg-[#f0f2f5] border-[#d1d7db] text-[#54656f] hover:border-[#b8c2c8]'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={lossReason}
                onChange={(e) => setLossReason(e.target.value)}
                placeholder="Descreva o motivo pelo qual a negociação não avançou..."
                className={`w-full px-3 py-2 rounded-lg text-xs border resize-none focus:outline-none focus:border-[#00a884] ${
                  darkMode
                    ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef]'
                    : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21]'
                }`}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-[#2a3942] hover:bg-[#374248] text-[#e9edef]'
                  : 'bg-[#f0f2f5] hover:bg-[#e2e6ea] text-[#111b21]'
              }`}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 ${
                isWon
                  ? 'bg-[#00a884] hover:bg-[#02906f]'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isSubmitting
                ? 'Salvando...'
                : isWon
                ? 'Confirmar ganho'
                : 'Confirmar perda'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
