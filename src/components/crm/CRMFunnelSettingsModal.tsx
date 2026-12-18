import React, { useState, useEffect } from 'react';
import {
  X,
  ArrowUp,
  ArrowDown,
  Plus,
  Check,
  Loader2,
  AlertCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { CRMPipeline, CRMStageItem, CRMStageType } from '../../types';
import { CRM_STAGE_COLOR_PRESETS, getStageTypeLabel } from '../../utils/crmHelpers';
import { CRMActionResult } from '../../hooks/useCRM';

interface CRMFunnelSettingsModalProps {
  isOpen: boolean;
  pipeline: CRMPipeline | null;
  stages: CRMStageItem[];
  darkMode: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onRenamePipeline: (
    pipelineId: string,
    accountId: string,
    newName: string
  ) => Promise<CRMActionResult>;
  onUpdateStage: (
    stageId: string,
    accountId: string,
    updates: { name?: string; color?: string; position?: number }
  ) => Promise<CRMActionResult>;
  onReorderStages: (accountId: string, orderedStageIds: string[]) => Promise<CRMActionResult>;
  onCreateStage: (
    pipelineId: string,
    accountId: string,
    payload: { name: string; color: string; stageType: CRMStageType }
  ) => Promise<CRMActionResult>;
}

export const CRMFunnelSettingsModal: React.FC<CRMFunnelSettingsModalProps> = ({
  isOpen,
  pipeline,
  stages,
  darkMode,
  isAdmin,
  onClose,
  onRenamePipeline,
  onUpdateStage,
  onReorderStages,
  onCreateStage,
}) => {
  const [pipelineName, setPipelineName] = useState('');
  const [stageEdits, setStageEdits] = useState<Record<string, { name: string; color: string }>>({});
  const [newStageName, setNewStageName] = useState('');
  const [newStageColor, setNewStageColor] = useState('#00a884');
  const [newStageType, setNewStageType] = useState<CRMStageType>('open');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !pipeline) return;
    setPipelineName(pipeline.name);
    const map: Record<string, { name: string; color: string }> = {};
    for (const s of stages) {
      map[s.id] = { name: s.name, color: s.color };
    }
    setStageEdits(map);
    setNewStageName('');
    setNewStageColor('#00a884');
    setNewStageType('open');
    setErrorMsg(null);
    setFeedback(null);
  }, [isOpen, pipeline?.id, stages]);

  if (!isOpen || !pipeline || !isAdmin) return null;

  const showSuccess = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleSavePipelineName = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusyKey('pipeline');
    const res = await onRenamePipeline(pipeline.id, pipeline.accountId, pipelineName);
    setBusyKey(null);
    if (!res.success) {
      setErrorMsg(res.error || 'Erro ao renomear funil.');
      return;
    }
    showSuccess('Nome do funil atualizado.');
  };

  const handleSaveStage = async (stage: CRMStageItem) => {
    const edited = stageEdits[stage.id];
    if (!edited) return;
    setErrorMsg(null);
    setBusyKey(`stage:${stage.id}`);
    const res = await onUpdateStage(stage.id, pipeline.accountId, {
      name: edited.name,
      color: edited.color,
    });
    setBusyKey(null);
    if (!res.success) {
      setErrorMsg(res.error || 'Erro ao atualizar etapa.');
      return;
    }
    showSuccess(`Etapa "${edited.name.trim()}" salva.`);
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= stages.length) return;
    setErrorMsg(null);
    const ids = stages.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIndex, 0, moved);
    setBusyKey('reorder');
    const res = await onReorderStages(pipeline.accountId, ids);
    setBusyKey(null);
    if (!res.success) {
      setErrorMsg(res.error || 'Erro ao reordenar etapas.');
      return;
    }
    showSuccess('Ordem das etapas atualizada.');
  };

  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStageName.trim()) return;
    setErrorMsg(null);
    setBusyKey('create_stage');
    const res = await onCreateStage(pipeline.id, pipeline.accountId, {
      name: newStageName.trim(),
      color: newStageColor,
      stageType: newStageType,
    });
    setBusyKey(null);
    if (!res.success) {
      setErrorMsg(res.error || 'Erro ao adicionar nova etapa.');
      return;
    }
    setNewStageName('');
    showSuccess('Nova etapa adicionada ao funil.');
  };

  const inputClass = `w-full px-3 py-2 rounded-lg text-xs border focus:outline-none focus:border-[#00a884] ${
    darkMode
      ? 'bg-[#111b21] border-[#2f3b43] text-[#e9edef]'
      : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21]'
  }`;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div
        className={`w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${
          darkMode
            ? 'bg-[#202c33] border-[#2f3b43] text-[#e9edef]'
            : 'bg-white border-[#d1d7db] text-[#111b21]'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${
            darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-[#00a884]" />
            <div>
              <h2 className="font-semibold text-base">Configurações do funil</h2>
              <p className={`text-xs ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                Gerencie o nome do funil, etapas, cores e ordem (somente administradores)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              darkMode ? 'hover:bg-[#374248] text-[#8696a0]' : 'hover:bg-[#f0f2f5] text-[#54656f]'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                darkMode
                  ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                darkMode
                  ? 'bg-emerald-950/35 border-[#00a884]/40 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <Check className="w-4 h-4 shrink-0 text-[#00a884]" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Rename Pipeline */}
          <form
            onSubmit={handleSavePipelineName}
            className={`p-4 rounded-xl border space-y-2.5 ${
              darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
            }`}
          >
            <label className="block text-xs font-semibold">Nome do funil</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={pipelineName}
                onChange={(e) => setPipelineName(e.target.value)}
                className={inputClass}
                required
              />
              <button
                type="submit"
                disabled={busyKey === 'pipeline' || !pipelineName.trim()}
                className="px-4 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {busyKey === 'pipeline' ? 'Salvando...' : 'Renomear'}
              </button>
            </div>
          </form>

          {/* Existing Stages (preserve stage_type and IDs; no deletion/deactivation) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00a884]">
                Etapas existentes ({stages.length})
              </h3>
              <span className={`text-[11px] ${darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'}`}>
                Tipo de etapa preservado para integridade do histórico
              </span>
            </div>

            <div className="space-y-2">
              {stages.map((stage, idx) => {
                const edit = stageEdits[stage.id] || { name: stage.name, color: stage.color };
                const isDirty = edit.name.trim() !== stage.name || edit.color !== stage.color;
                const isSavingThis = busyKey === `stage:${stage.id}`;

                return (
                  <div
                    key={stage.id}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-3 ${
                      darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
                    }`}
                  >
                    {/* Reorder arrows */}
                    <div className="flex sm:flex-col items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || busyKey === 'reorder'}
                        onClick={() => handleMoveOrder(idx, -1)}
                        className={`p-1 rounded border transition-colors cursor-pointer disabled:opacity-30 ${
                          darkMode
                            ? 'border-[#2f3b43] hover:bg-[#2a3942]'
                            : 'border-[#d1d7db] hover:bg-[#e9edef]'
                        }`}
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === stages.length - 1 || busyKey === 'reorder'}
                        onClick={() => handleMoveOrder(idx, 1)}
                        className={`p-1 rounded border transition-colors cursor-pointer disabled:opacity-30 ${
                          darkMode
                            ? 'border-[#2f3b43] hover:bg-[#2a3942]'
                            : 'border-[#d1d7db] hover:bg-[#e9edef]'
                        }`}
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Stage name & immutable type */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: edit.color }}
                        />
                        <input
                          type="text"
                          value={edit.name}
                          onChange={(e) =>
                            setStageEdits((prev) => ({
                              ...prev,
                              [stage.id]: { ...edit, name: e.target.value },
                            }))
                          }
                          className={inputClass}
                        />
                        <span
                          className={`px-2 py-1 rounded text-[10px] font-medium border shrink-0 ${
                            darkMode
                              ? 'bg-[#202c33] border-[#2f3b43] text-[#aebac1]'
                              : 'bg-white border-[#d1d7db] text-[#54656f]'
                          }`}
                          title="Tipo da etapa não pode ser alterado"
                        >
                          {getStageTypeLabel(stage.stageType)}
                        </span>
                      </div>

                      {/* Color Swatches */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CRM_STAGE_COLOR_PRESETS.map((presetColor) => (
                          <button
                            key={presetColor}
                            type="button"
                            onClick={() =>
                              setStageEdits((prev) => ({
                                ...prev,
                                [stage.id]: { ...edit, color: presetColor },
                              }))
                            }
                            style={{ backgroundColor: presetColor }}
                            className={`w-4 h-4 rounded-full transition-transform cursor-pointer flex items-center justify-center ${
                              edit.color.toLowerCase() === presetColor.toLowerCase()
                                ? 'scale-125 ring-2 ring-white/80'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                            title={presetColor}
                          >
                            {edit.color.toLowerCase() === presetColor.toLowerCase() && (
                              <Check className="w-2.5 h-2.5 text-white" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!isDirty || isSavingThis}
                      onClick={() => handleSaveStage(stage)}
                      className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      {isSavingThis && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>Salvar</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add New Stage */}
          <form
            onSubmit={handleAddStage}
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#111b21] border-[#2a3942]' : 'bg-[#f8fafb] border-[#e9edef]'
            }`}
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#00a884] flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar nova etapa</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] mb-1 text-[#8696a0]">Nome da etapa</label>
                <input
                  type="text"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="Ex.: Proposta enviada"
                  className={inputClass}
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] mb-1 text-[#8696a0]">Tipo de etapa</label>
                <select
                  value={newStageType}
                  onChange={(e) => setNewStageType(e.target.value as CRMStageType)}
                  className={inputClass}
                >
                  <option value="open">Em aberto (open)</option>
                  <option value="won">Ganho (won)</option>
                  <option value="lost">Perdido (lost)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8696a0] mr-1">Cor:</span>
                {CRM_STAGE_COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewStageColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-4 h-4 rounded-full cursor-pointer flex items-center justify-center ${
                      newStageColor === c ? 'scale-125 ring-2 ring-white/80' : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    {newStageColor === c && <Check className="w-2.5 h-2.5 text-white" />}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={busyKey === 'create_stage' || !newStageName.trim()}
                className="px-4 py-2 rounded-lg bg-[#00a884] hover:bg-[#02906f] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {busyKey === 'create_stage' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Adicionar etapa</span>
              </button>
            </div>
          </form>
        </div>

        <div
          className={`px-5 py-3 border-t flex justify-end shrink-0 ${
            darkMode ? 'border-[#2a3942]' : 'border-[#e9edef]'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              darkMode
                ? 'bg-[#2a3942] hover:bg-[#374248] text-[#e9edef]'
                : 'bg-[#f0f2f5] hover:bg-[#e2e6ea] text-[#111b21]'
            }`}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
