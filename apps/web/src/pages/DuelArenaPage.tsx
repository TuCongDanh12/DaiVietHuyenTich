import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Flag,
  HelpCircle,
  Lock,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  canActivateInResponse,
  canDeclareAttack,
  computeEffectiveStats,
  getCardDef,
  getCardEffect,
  getElementCombatBonus,
  getRequiredTributes,
  type CardDefinition,
  type CardInstance,
  type GameState,
  type Phase,
} from '@dvht/shared-engine';
import { soundEngine } from '../audio/soundEngine';
import { CardFrame3D } from '../components/card/CardFrame3D';
import { CardInspector } from '../components/card/CardInspector';
import { AnimationOverlay, ChainStackOverlay } from '../components/effects/AnimationOverlay';
import {
  BattleReplayModal,
  ChainPromptModal,
  DiscardLimitModal,
  GameOverModal,
  GraveyardModal,
  TributeModal,
} from '../components/modals/DuelModals';
import { HowToPlayModal } from '../components/modals/HowToPlayModal';
import { useAuthStore } from '../stores/authStore';
import { useDeckStore } from '../stores/deckStore';
import { useMatchStore } from '../stores/matchStore';

const PHASE_LABELS: Record<Phase, string> = {
  DRAW: 'Rút Bài',
  STANDBY: 'Chuẩn Bị',
  MAIN_1: 'Pha Chính 1',
  BATTLE: 'Giao Tranh',
  MAIN_2: 'Pha Chính 2',
  END: 'Kết Thúc',
};

function CardBackTile({
  label,
  vertical = true,
  onClick,
  highlight = false,
  compact = false,
}: {
  label?: string;
  vertical?: boolean;
  onClick?: () => void;
  highlight?: boolean;
  compact?: boolean;
}) {
  const sizeCls = compact
    ? 'w-[54px] sm:w-[60px] aspect-[5/7]'
    : vertical
      ? 'w-[60px] sm:w-[68px] xl:w-[74px] aspect-[5/7]'
      : 'w-[76px] sm:w-[86px] xl:w-[94px] aspect-[7/5]';

  return (
    <div
      onClick={onClick}
      className={`${sizeCls} rounded-lg border-2 ${
        highlight ? 'border-rose-400 ring-2 ring-rose-500/60 cursor-pointer' : 'border-amber-600/70'
      } bg-gradient-to-br from-[#3a1212] via-[#1c0a0a] to-[#0f0606] flex flex-col items-center justify-center shadow-md select-none`}
    >
      <div className="w-7 h-7 rounded-full border border-amber-400/50 flex items-center justify-center text-[9px] font-display font-bold text-amber-400/80">
        ĐV
      </div>
      {label && <span className="mt-0.5 text-[7px] text-amber-300/70 font-semibold">{label}</span>}
    </div>
  );
}

function LpBar({
  name,
  usernameTag,
  lp,
  maxLp = 8000,
  tone,
  subText,
}: {
  name: string;
  usernameTag?: string;
  lp: number;
  maxLp?: number;
  tone: 'opp' | 'me';
  subText?: string;
}) {
  const pct = Math.max(0, Math.min(100, (lp / Math.max(maxLp, lp, 1)) * 100));
  const isOpp = tone === 'opp';

  return (
    <div
      className={`min-w-[200px] sm:min-w-[250px] px-3 py-1.5 rounded-xl border backdrop-blur ${
        isOpp
          ? 'bg-rose-950/75 border-rose-500/50'
          : 'bg-emerald-950/75 border-emerald-500/50'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-xs font-bold truncate ${isOpp ? 'text-rose-100' : 'text-emerald-100'}`}>
            {name}
          </span>
          {usernameTag && (
            <span className="px-1.5 py-0.5 rounded bg-black/45 border border-amber-400/30 text-[9px] font-mono text-amber-200/90 shrink-0">
              {usernameTag}
            </span>
          )}
        </div>
        <span className={`font-mono text-sm font-black shrink-0 ${isOpp ? 'text-rose-300' : 'text-emerald-300'}`}>
          {lp.toLocaleString()} LP
        </span>
      </div>
      <div className="w-full h-2 rounded-full bg-black/60 overflow-hidden border border-white/10">
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            isOpp
              ? 'bg-gradient-to-r from-red-600 via-rose-500 to-amber-400'
              : 'bg-gradient-to-r from-emerald-600 via-teal-400 to-cyan-300'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {subText && <div className="mt-0.5 text-[10px] text-amber-100/70">{subText}</div>}
    </div>
  );
}

export function DuelArenaPage({ soloMode = false }: { soloMode?: boolean }) {
  const navigate = useNavigate();
  const { user, getEffectiveDisplayName } = useAuthStore();
  const { getActiveDeck } = useDeckStore();
  const {
    mode,
    myPlayerId,
    roomState,
    gameState,
    activeVisualEvent,
    actionError,
    opponentConnected,
    reconnectDeadline,
    startSoloMatch,
    sendGameAction,
    requestRematch,
    leavePvp,
  } = useMatchStore();

  const [inspectedDef, setInspectedDef] = useState<CardDefinition | null>(null);
  const [inspectedStats, setInspectedStats] = useState<{ atk?: number; def?: number }>({});
  const [pinnedInspectId, setPinnedInspectId] = useState<string | null>(null);
  const [selectedHandId, setSelectedHandId] = useState<string | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [attackingSourceId, setAttackingSourceId] = useState<string | null>(null);
  const [tributeTargetCard, setTributeTargetCard] = useState<{
    instanceId: string;
    def: CardDefinition;
    required: number;
    setFaceDown: boolean;
  } | null>(null);
  const [gyModal, setGyModal] = useState<{ title: string; ids: string[] } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [muted, setMuted] = useState(soundEngine.muted);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const justDraggedRef = useRef(false);
  const [dragArrow, setDragArrow] = useState<{
    attackerId: string;
    startX: number;
    startY: number;
    pointerStartY: number;
    curX: number;
    curY: number;
    moved: boolean;
    canAttack: boolean;
    canToDefense: boolean;
    hoverTargetId: string | null;
    hoverDirect: boolean;
    hoverToDefense: boolean;
  } | null>(null);

  useEffect(() => {
    if (soloMode && mode !== 'SOLO') {
      const name = getEffectiveDisplayName();
      startSoloMatch(name, getActiveDeck());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soloMode]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Auto-advance DRAW and STANDBY phases for the active player so turn lands directly in MAIN_1
  useEffect(() => {
    if (!gameState || !myPlayerId || gameState.winnerId) return;
    if (gameState.activePlayerId !== myPlayerId) return;
    if (gameState.pendingPrompt || gameState.chain.length > 0) return;
    if (gameState.phase !== 'DRAW' && gameState.phase !== 'STANDBY') return;

    const timer = setTimeout(() => {
      sendGameAction({ type: 'ADVANCE_PHASE' });
    }, 220);
    return () => clearTimeout(timer);
  }, [gameState, myPlayerId, sendGameAction]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedHandId(null);
        setSelectedFieldId(null);
        setAttackingSourceId(null);
        setTributeTargetCard(null);
        setPinnedInspectId(null);
        setInspectedDef(null);
        setInspectedStats({});
      } else if (e.key === ' ' && gameState && myPlayerId) {
        if (document.activeElement?.tagName === 'INPUT') return;
        e.preventDefault();
        if (
          gameState.pendingPrompt?.type === 'CHAIN_RESPONSE' &&
          gameState.pendingPrompt.waitingPlayerId === myPlayerId
        ) {
          sendGameAction({ type: 'CHAIN_PASS' });
        } else if (gameState.activePlayerId === myPlayerId && !gameState.pendingPrompt) {
          sendGameAction({ type: 'ADVANCE_PHASE' });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState, myPlayerId, sendGameAction]);

  const oppId = useMemo(() => {
    if (!gameState || !myPlayerId) return '';
    return gameState.playerOrder[0] === myPlayerId ? gameState.playerOrder[1] : gameState.playerOrder[0];
  }, [gameState, myPlayerId]);

  const castState = gameState as unknown as GameState | null;

  const eligibleChainCards = useMemo(() => {
    if (!gameState || !castState || !myPlayerId) return [];
    if (gameState.pendingPrompt?.type !== 'CHAIN_RESPONSE' || gameState.pendingPrompt.waitingPlayerId !== myPlayerId) {
      return [];
    }
    const me = gameState.players[myPlayerId];
    if (!me) return [];
    const pool = [...me.hand, ...me.spellTrapZones, ...me.monsterZones]
      .filter((id): id is string => Boolean(id))
      .map((id) => gameState.cards[id])
      .filter((c): c is CardInstance => Boolean(c && !('hidden' in c)));

    return pool.filter((c) => canActivateInResponse(castState, c, myPlayerId));
  }, [gameState, castState, myPlayerId]);

  // Pointer drag-to-attack global listeners with SVG arrow tracking (must be BEFORE any early return!)
  useEffect(() => {
    if (!dragArrow) return;

    const findHitTarget = (x: number, y: number): { targetId: string | null; direct: boolean } => {
      const els = document.elementsFromPoint(x, y);
      for (const el of els) {
        const targetId = el.getAttribute('data-attack-target');
        if (targetId) return { targetId, direct: false };
        if (el.getAttribute('data-attack-direct') === 'true') return { targetId: null, direct: true };
      }
      return { targetId: null, direct: false };
    };

    const onMove = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - dragArrow.startX, e.clientY - dragArrow.startY);
      const moved = dragArrow.moved || dist > 8;
      const hit =
        moved && dragArrow.canAttack ? findHitTarget(e.clientX, e.clientY) : { targetId: null, direct: false };
      const dy = e.clientY - dragArrow.pointerStartY;
      const hoverToDefense = moved && dragArrow.canToDefense && !hit.targetId && !hit.direct && dy >= 36;
      setDragArrow((prev) =>
        prev
          ? {
              ...prev,
              curX: e.clientX,
              curY: e.clientY,
              moved,
              hoverTargetId: hit.targetId,
              hoverDirect: hit.direct,
              hoverToDefense,
            }
          : null,
      );
    };

    const onUp = (e: PointerEvent) => {
      if (dragArrow.moved) {
        justDraggedRef.current = true;
        setTimeout(() => {
          justDraggedRef.current = false;
        }, 0);
      }
      if (dragArrow.moved && gameState && myPlayerId) {
        const hit = dragArrow.canAttack ? findHitTarget(e.clientX, e.clientY) : { targetId: null, direct: false };
        const attCard = gameState.cards[dragArrow.attackerId];
        if (attCard && !('hidden' in attCard)) {
          const dy = e.clientY - dragArrow.pointerStartY;
          if (dragArrow.canAttack && hit.targetId) {
            sendGameAction({
              type: 'QUICK_ATTACK',
              attackerInstanceId: dragArrow.attackerId,
              targetInstanceId: hit.targetId,
            });
            setAttackingSourceId(null);
            setSelectedFieldId(null);
          } else if (dragArrow.canAttack && hit.direct) {
            sendGameAction({
              type: 'QUICK_ATTACK',
              attackerInstanceId: dragArrow.attackerId,
              targetInstanceId: null,
            });
            setAttackingSourceId(null);
            setSelectedFieldId(null);
          } else if (dragArrow.canToDefense && dy >= 36) {
            sendGameAction({
              type: 'CHANGE_POSITION',
              instanceId: dragArrow.attackerId,
            });
            setAttackingSourceId(null);
            setSelectedFieldId(null);
          }
        }
      }
      setDragArrow(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [
    dragArrow?.attackerId,
    dragArrow?.canAttack,
    dragArrow?.canToDefense,
    dragArrow?.moved,
    dragArrow?.pointerStartY,
    dragArrow?.startX,
    dragArrow?.startY,
    gameState,
    myPlayerId,
    sendGameAction,
  ]);

  if (!gameState || !myPlayerId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0908] text-amber-200">
        Đang chuẩn bị bàn đấu...
      </div>
    );
  }

  const me = gameState.players[myPlayerId]!;
  const opp = gameState.players[oppId]!;
  const isMyTurn = gameState.activePlayerId === myPlayerId;
  const isMainPhase = gameState.phase === 'MAIN_1' || gameState.phase === 'MAIN_2';

  const deadline = roomState?.chainDeadline ?? roomState?.turnDeadline;
  const secondsLeft = deadline ? Math.max(0, Math.ceil((deadline - nowMs) / 1000)) : null;

  const clearInspect = () => {
    if (pinnedInspectId) return;
    setInspectedDef(null);
    setInspectedStats({});
  };

  const showCardInfo = (inst: CardInstance) => {
    const def = getCardDef(inst.cardId);
    if (!def) return;
    setInspectedDef(def);
    if (castState && (inst.zone === 'MONSTER_ZONE' || inst.isToken)) {
      const st = computeEffectiveStats(castState, inst.instanceId);
      setInspectedStats({ atk: st.atk, def: st.def });
    } else {
      setInspectedStats({});
    }
  };

  const inspectCard = (inst: CardInstance) => {
    if (pinnedInspectId) return;
    showCardInfo(inst);
  };

  const togglePinInspect = (inst: CardInstance) => {
    if (pinnedInspectId === inst.instanceId) {
      setPinnedInspectId(null);
      setInspectedDef(null);
      setInspectedStats({});
      return;
    }
    setPinnedInspectId(inst.instanceId);
    showCardInfo(inst);
  };

  const handleSummonFromHand = (card: CardInstance, setFaceDown: boolean) => {
    const def = getCardDef(card.cardId);
    if (!def || !castState) return;
    const req = getRequiredTributes(castState, card, myPlayerId);
    if (req > 0) {
      const myMons = me.monsterZones
        .map((id) => gameState.cards[id ?? ''])
        .filter((c): c is CardInstance => Boolean(c && !('hidden' in c)));
      if (myMons.length === 0) {
        sendGameAction({ type: setFaceDown ? 'SET_MONSTER' : 'NORMAL_SUMMON', instanceId: card.instanceId });
        return;
      }
      setTributeTargetCard({ instanceId: card.instanceId, def, required: req, setFaceDown });
      setSelectedHandId(null);
      return;
    }
    sendGameAction({
      type: setFaceDown ? 'SET_MONSTER' : 'NORMAL_SUMMON',
      instanceId: card.instanceId,
    });
    setSelectedHandId(null);
  };

  const handleChainCardActivate = (card: CardInstance) => {
    const def = getCardDef(card.cardId);
    if (!def) return;
    if (def.category === 'TRAP') {
      sendGameAction({ type: 'ACTIVATE_TRAP', instanceId: card.instanceId });
    } else if (def.category === 'SPELL') {
      sendGameAction({ type: 'ACTIVATE_SPELL', instanceId: card.instanceId });
    } else {
      sendGameAction({ type: 'ACTIVATE_EFFECT', instanceId: card.instanceId });
    }
  };

  const myMonstersList = me.monsterZones
    .map((id) => gameState.cards[id ?? ''])
    .filter((c): c is CardInstance => Boolean(c && !('hidden' in c)));

  const oppHasMonsters = opp.monsterZones.some((id) => id !== null);

  const canQuickAttackCard = (c: CardInstance | undefined): boolean => {
    if (!c || !isMyTurn || gameState.turnNumber <= 1 || gameState.pendingPrompt) return false;
    if (gameState.phase !== 'MAIN_1' && gameState.phase !== 'BATTLE') return false;
    const st = castState ? computeEffectiveStats(castState, c.instanceId) : null;
    if (st?.cannotAttack) return false;
    if (c.position === 'FACE_UP_ATK') return c.attacksRemaining > 0;
    // In MAIN_1, a DEF card placed on an earlier turn can auto-flip/switch to ATK and attack
    return (
      gameState.phase === 'MAIN_1' &&
      c.turnPlacedOnField < gameState.turnNumber &&
      !c.hasChangedPositionThisTurn &&
      !(st?.cannotChangePosition ?? false)
    );
  };

  const canQuickAttackDirect = (c: CardInstance | undefined): boolean => {
    if (!canQuickAttackCard(c) || !c) return false;
    if (!oppHasMonsters) return true;
    const st = castState ? computeEffectiveStats(castState, c.instanceId) : null;
    return Boolean(st?.canDirectAttack && !c.cannotDirectAttack);
  };

  const canSwitchToDefCard = (c: CardInstance | undefined): boolean => {
    if (!c || !isMyTurn || !isMainPhase || gameState.pendingPrompt) return false;
    if (c.position !== 'FACE_UP_ATK') return false;
    if (c.turnPlacedOnField >= gameState.turnNumber) return false;
    if (c.hasAttackedThisTurn || c.hasChangedPositionThisTurn) return false;
    const st = castState ? computeEffectiveStats(castState, c.instanceId) : null;
    return !(st?.cannotChangePosition ?? false);
  };

  const executeAttack = (attackerId: string, targetId: string | null) => {
    sendGameAction({
      type: 'QUICK_ATTACK',
      attackerInstanceId: attackerId,
      targetInstanceId: targetId,
    });
    setAttackingSourceId(null);
    setSelectedFieldId(null);
  };

  const selectedHandCard = selectedHandId ? gameState.cards[selectedHandId] : undefined;
  const selectedFieldCard = selectedFieldId ? gameState.cards[selectedFieldId] : undefined;
  const attackingCard = attackingSourceId ? gameState.cards[attackingSourceId] : undefined;
  const armedAttacker =
    attackingCard && !('hidden' in attackingCard) && canQuickAttackCard(attackingCard)
      ? attackingCard
      : undefined;

  const oppRoomPlayer = roomState?.players.find((p) => p.playerId === oppId);
  const oppUsernameTag =
    mode === 'SOLO'
      ? 'Bot AI'
      : oppRoomPlayer?.username
        ? `@${oppRoomPlayer.username}`
        : 'Khách';
  const myUsernameTag = user?.username ? `@${user.username}` : 'Khách';

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col bg-[#090706] text-amber-50 select-none">
      {/* Top HUD Bar: Always visible Opponent HP Bar (also drop target for direct attack) + Turn Status */}
      <header className="relative z-20 px-3 py-1.5 bg-[#140e0b]/95 border-b border-amber-500/25 flex items-center justify-between gap-2 shrink-0">
        <div
          data-attack-direct={isMyTurn && gameState.turnNumber > 1 && !oppHasMonsters ? 'true' : undefined}
          className={`flex items-center gap-3 min-w-0 rounded-xl transition ${
            (armedAttacker && canQuickAttackDirect(armedAttacker)) || dragArrow?.hoverDirect
              ? 'ring-2 ring-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.45)]'
              : ''
          }`}
        >
          <LpBar
            name={opp.displayName}
            usernameTag={oppUsernameTag}
            lp={opp.lp}
            tone="opp"
            subText={`Bài trên tay: ${opp.hand.length} • Bộ bài: ${opp.deckCount}`}
          />

          {/* Opponent hidden hand mini fan */}
          <div className="hidden sm:flex items-center gap-0.5">
            {opp.hand.map((id) => (
              <div
                key={id}
                className="w-4 h-6 rounded-sm border border-amber-500/45 bg-gradient-to-b from-[#4a1616] to-[#1a0808] shadow"
              />
            ))}
          </div>

          {!opponentConnected && (
            <div className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400 text-[11px] font-bold text-amber-200 flex items-center gap-1 animate-pulse">
              <WifiOff className="w-3.5 h-3.5" />
              Mất kết nối {reconnectDeadline ? `(${Math.max(0, Math.ceil((reconnectDeadline - nowMs) / 1000))}s)` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs shrink-0">
          <div className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 font-bold text-amber-200 flex items-center gap-2">
            <span>Lượt {gameState.turnNumber}</span>
            <span className="text-amber-400/60">•</span>
            <span className={isMyTurn ? 'text-emerald-300' : 'text-rose-300'}>
              {isMyTurn ? 'LƯỢT BẠN' : 'LƯỢT ĐỐI THỦ'}
            </span>
            <span className="text-amber-400/60">•</span>
            <span className="text-amber-300">{PHASE_LABELS[gameState.phase]}</span>
          </div>

          {secondsLeft !== null && (
            <span className="px-2.5 py-1 rounded-lg bg-black/50 border border-amber-500/30 font-mono font-bold text-amber-300">
              {secondsLeft}s
            </span>
          )}

          <button
            onClick={() => setGuideOpen(true)}
            className="p-1.5 rounded-lg bg-sky-900/60 hover:bg-sky-800 border border-sky-500/35 text-sky-200 cursor-pointer"
            title="Hướng dẫn chơi"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              soundEngine.muted = !muted;
              setMuted(!muted);
            }}
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 cursor-pointer"
            title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-stone-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
          </button>
          <button
            onClick={() => sendGameAction({ type: 'SURRENDER' })}
            className="px-2.5 py-1.5 rounded-lg bg-rose-900/70 hover:bg-rose-800 border border-rose-500/40 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" /> Đầu Hàng
          </button>
        </div>
      </header>

      {/* Action Error Toast */}
      {actionError && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-rose-900/95 border border-rose-400 text-xs font-bold text-white shadow-xl">
          {actionError}
        </div>
      )}

      <AnimationOverlay event={activeVisualEvent} />
      <ChainStackOverlay chain={gameState.chain} />

      {/* Attack / Defense Targeting Arrow Overlay (SVG) */}
      {dragArrow?.moved && (
        <svg className="pointer-events-none fixed inset-0 w-screen h-screen z-50 overflow-visible">
          <defs>
            <linearGradient id="atkArrowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#ef4444" />
            </linearGradient>
            <linearGradient id="defArrowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <marker
              id="atkArrowHead"
              viewBox="0 0 12 12"
              refX="9"
              refY="6"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 11 6 L 0 11 z" fill="#ef4444" />
            </marker>
            <marker
              id="defArrowHead"
              viewBox="0 0 12 12"
              refX="9"
              refY="6"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 11 6 L 0 11 z" fill="#38bdf8" />
            </marker>
          </defs>
          {(() => {
            const isDef = dragArrow.hoverToDefense || (!dragArrow.canAttack && dragArrow.canToDefense);
            const activeDef = dragArrow.hoverToDefense;
            return (
              <>
                <line
                  x1={dragArrow.startX}
                  y1={dragArrow.startY}
                  x2={dragArrow.curX}
                  y2={dragArrow.curY}
                  stroke={
                    isDef
                      ? activeDef
                        ? 'rgba(56,189,248,0.4)'
                        : 'rgba(56,189,248,0.18)'
                      : 'rgba(239,68,68,0.35)'
                  }
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <line
                  x1={dragArrow.startX}
                  y1={dragArrow.startY}
                  x2={dragArrow.curX}
                  y2={dragArrow.curY}
                  stroke={isDef ? 'url(#defArrowGrad)' : 'url(#atkArrowGrad)'}
                  strokeOpacity={isDef && !activeDef ? 0.55 : 1}
                  strokeWidth="5"
                  strokeDasharray="10 6"
                  strokeLinecap="round"
                  markerEnd={isDef ? 'url(#defArrowHead)' : 'url(#atkArrowHead)'}
                />
                <circle
                  cx={dragArrow.startX}
                  cy={dragArrow.startY}
                  r="7"
                  fill={isDef ? '#38bdf8' : '#fbbf24'}
                />
                {activeDef ? (
                  <g transform={`translate(${dragArrow.curX + 14}, ${dragArrow.curY - 14})`}>
                    <rect
                      x="0"
                      y="-14"
                      width="142"
                      height="24"
                      rx="8"
                      fill="#0c4a6e"
                      stroke="#7dd3fc"
                      strokeWidth="1.5"
                    />
                    <text x="71" y="2" textAnchor="middle" fill="#e0f2fe" fontSize="11" fontWeight="bold">
                      🛡 Đổi Sang Thế Thủ
                    </text>
                  </g>
                ) : (
                  (dragArrow.hoverTargetId || dragArrow.hoverDirect) && (
                    <g transform={`translate(${dragArrow.curX + 14}, ${dragArrow.curY - 14})`}>
                      <rect
                        x="0"
                        y="-14"
                        width="124"
                        height="24"
                        rx="8"
                        fill="#7f1d1d"
                        stroke="#fca5a5"
                        strokeWidth="1.5"
                      />
                      <text x="62" y="2" textAnchor="middle" fill="#fef2f2" fontSize="11" fontWeight="bold">
                        {dragArrow.hoverDirect ? '⚔️ Đánh Trực Tiếp!' : '⚔️ Tấn Công!'}
                      </text>
                    </g>
                  )
                )}
              </>
            );
          })()}
        </svg>
      )}

      {/* Main Arena Body */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[260px_1fr_220px] overflow-hidden">
        {/* Left Sidebar: Card Inspector */}
        <aside className="hidden lg:block h-full p-2 border-r border-amber-500/15 bg-[#100b09]/90 overflow-hidden">
          <CardInspector
            card={inspectedDef}
            effectiveAtk={inspectedStats.atk}
            effectiveDef={inspectedStats.def}
          />
        </aside>

        {/* Center Arena: Flanking Spell/Trap Wings + 2 Center Monster Rows + Player Hand */}
        <main className="relative flex flex-col justify-between min-h-0 overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(120,35,20,0.22),rgba(9,7,6,0.98)_75%)]">
          {/* Battlefield Grid: Left Wing (Opponent S/T) | Center (2 Monster Rows) | Right Wing (Your S/T) */}
          <div className="flex-1 min-h-0 flex items-center justify-center gap-3 px-3 py-1 overflow-y-auto">
            {/* LEFT WING: Opponent Spell/Trap + Field + GY */}
            <div className="hidden md:flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-black/35 border border-rose-500/20 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300/80">
                Phép / Bẫy Địch
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {opp.spellTrapZones.map((id, idx) => {
                  const card = id ? gameState.cards[id] : null;
                  return (
                    <div
                      key={`opp_st_${idx}`}
                      className="w-[54px] sm:w-[60px] aspect-[5/7] rounded-lg border border-rose-500/25 bg-black/40 flex items-center justify-center"
                    >
                      {card &&
                        ('hidden' in card ? (
                          <CardBackTile label="Úp" compact />
                        ) : (
                          getCardDef(card.cardId) && (
                            <CardFrame3D
                              card={getCardDef(card.cardId)!}
                              size="board"
                              onHover={() => inspectCard(card)}
                              onHoverEnd={clearInspect}
                              onClick={() => togglePinInspect(card)}
                            />
                          )
                        ))}
                    </div>
                  );
                })}

                {/* Opp Field Zone in 6th cell of 2x3 wing */}
                <div className="w-[54px] sm:w-[60px] aspect-[5/7] rounded-lg border border-emerald-500/30 bg-black/40 flex items-center justify-center text-[8px] text-emerald-300/50">
                  {opp.fieldZone && gameState.cards[opp.fieldZone] && !('hidden' in gameState.cards[opp.fieldZone]!) ? (
                    (() => {
                      const fc = gameState.cards[opp.fieldZone!] as CardInstance;
                      const fd = getCardDef(fc.cardId);
                      return fd ? (
                        <CardFrame3D
                          card={fd}
                          size="board"
                          onHover={() => inspectCard(fc)}
                          onHoverEnd={clearInspect}
                          onClick={() => togglePinInspect(fc)}
                        />
                      ) : null;
                    })()
                  ) : (
                    <span>Trận Đồ</span>
                  )}
                </div>
              </div>

              <button
                onClick={() => setGyModal({ title: 'Âm Phủ Đối Thủ', ids: opp.graveyard })}
                className="w-full py-1 rounded-lg border border-stone-700 bg-black/50 text-[10px] font-semibold hover:border-amber-400 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Skull className="w-3 h-3 text-stone-400" />
                Âm Phủ ({opp.graveyard.length})
              </button>
            </div>

            {/* CENTER ARENA: Only 2 Monster Rows facing each other + clean Action Bar */}
            <div className="flex flex-col items-center justify-center gap-2.5 py-1">
              <div className="flex flex-col items-center gap-2.5">
                {/* Opponent 5 Monster Zones */}
                <div className="flex items-center justify-center gap-2">
                  {opp.monsterZones.map((id, idx) => {
                    const locked = (opp.lockedMonsterSlots[idx] ?? 0) >= gameState.turnNumber;
                    const card = id ? gameState.cards[id] : null;
                    const activeDragAttacker = dragArrow?.moved ? gameState.cards[dragArrow.attackerId] : undefined;
                    const effectiveArm =
                      armedAttacker ??
                      (activeDragAttacker && !('hidden' in activeDragAttacker) ? activeDragAttacker : undefined);
                    const canAttackMonster = Boolean(effectiveArm && id);
                    const canDropDirectHere = Boolean(!id && !oppHasMonsters && effectiveArm && canQuickAttackDirect(effectiveArm));
                    const isArrowHover = Boolean(
                      (id && dragArrow?.hoverTargetId === id) || (!id && canDropDirectHere && dragArrow?.hoverDirect),
                    );

                    let bonusText: string | undefined;
                    if (canAttackMonster && effectiveArm && card && !('hidden' in card)) {
                      const attEl = computeEffectiveStats(castState!, effectiveArm.instanceId).element;
                      const defEl = computeEffectiveStats(castState!, card.instanceId).element;
                      const bonus = getElementCombatBonus(attEl, defEl);
                      if (bonus > 0) bonusText = `+${bonus}`;
                    }

                    return (
                      <div
                        key={`opp_m_${idx}`}
                        data-attack-target={id ?? undefined}
                        data-attack-direct={!id && !oppHasMonsters ? 'true' : undefined}
                        className={`relative w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] xl:w-[96px] xl:h-[96px] rounded-xl border-2 flex items-center justify-center transition ${
                          isArrowHover
                            ? 'border-red-400 bg-red-900/60 ring-4 ring-red-500 scale-105 cursor-crosshair'
                            : canAttackMonster
                              ? 'border-rose-400 bg-rose-950/45 ring-2 ring-rose-500 cursor-pointer'
                              : canDropDirectHere
                                ? 'border-rose-400/70 bg-rose-950/20 border-dashed'
                                : 'border-rose-500/30 bg-black/40'
                        }`}
                        onClick={() => {
                          if (canAttackMonster && armedAttacker && id) {
                            executeAttack(armedAttacker.instanceId, id);
                          }
                        }}
                      >
                        {locked && !card && <Lock className="w-5 h-5 text-rose-400/70" />}
                        {card &&
                          ('hidden' in card ? (
                            <CardBackTile
                              label="Úp Thủ"
                              vertical={false}
                              highlight={canAttackMonster || isArrowHover}
                              onClick={() => {
                                if (canAttackMonster && armedAttacker && id) {
                                  executeAttack(armedAttacker.instanceId, id);
                                }
                              }}
                            />
                          ) : (
                            (() => {
                              const def = getCardDef(card.cardId);
                              if (!def) return null;
                              const st = castState ? computeEffectiveStats(castState, card.instanceId) : null;
                              return (
                                <CardFrame3D
                                  card={def}
                                  size="board"
                                  landscape={card.position === 'FACE_UP_DEF'}
                                  effectiveAtk={st?.atk}
                                  effectiveDef={st?.def}
                                  badgeText={bonusText}
                                  onHover={() => inspectCard(card)}
                                  onHoverEnd={clearInspect}
                                  onClick={() => {
                                    if (canAttackMonster && armedAttacker && id) {
                                      executeAttack(armedAttacker.instanceId, id);
                                    } else {
                                      togglePinInspect(card);
                                    }
                                  }}
                                />
                              );
                            })()
                          ))}
                      </div>
                    );
                  })}
                </div>

                {/* Clean Battle Line & Turn Controls */}
                <div className="w-full flex items-center justify-center gap-2 py-0.5">
                  <div className="hidden sm:block flex-1 h-[1px] bg-gradient-to-r from-transparent via-amber-500/45 to-amber-400/70" />

                  <div className="flex items-center gap-2">
                    {isMyTurn && !gameState.pendingPrompt ? (
                      <>
                        {gameState.phase === 'BATTLE' && (
                          <button
                            onClick={() => sendGameAction({ type: 'ADVANCE_PHASE' })}
                            className="px-3.5 py-1 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg cursor-pointer"
                          >
                            🛡 Sang Pha Chính 2
                          </button>
                        )}
                        <button
                          onClick={() => sendGameAction({ type: 'END_TURN' })}
                          className="px-3.5 py-1 rounded-xl bg-gradient-to-r from-rose-700 to-red-700 hover:from-rose-600 hover:to-red-600 text-white font-extrabold text-xs shadow-lg cursor-pointer"
                        >
                          Kết Thúc Lượt ⏭
                        </button>
                      </>
                    ) : (
                      <span className="px-3 py-1 rounded-xl bg-black/50 border border-amber-500/20 text-[11px] font-semibold text-amber-200/75">
                        {isMyTurn ? 'Đang chờ xử lý...' : 'Đối thủ đang hành động...'}
                      </span>
                    )}

                    {armedAttacker && canQuickAttackDirect(armedAttacker) && (
                      <button
                        data-attack-direct="true"
                        onClick={() => executeAttack(armedAttacker.instanceId, null)}
                        className="px-3.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white animate-pulse cursor-pointer shadow-lg"
                      >
                        ⚔️ Kéo vào địch hoặc Click: Đánh Trực Tiếp LP!
                      </button>
                    )}
                  </div>

                  <div className="hidden sm:block flex-1 h-[1px] bg-gradient-to-l from-transparent via-amber-500/45 to-amber-400/70" />
                </div>

                {/* Player 5 Monster Zones */}
                <div className="flex items-center justify-center gap-2">
                  {me.monsterZones.map((id, idx) => {
                    const locked = (me.lockedMonsterSlots[idx] ?? 0) >= gameState.turnNumber;
                    const card = id ? (gameState.cards[id] as CardInstance | undefined) : undefined;
                    const def = card ? getCardDef(card.cardId) : undefined;
                    const st = card && castState ? computeEffectiveStats(castState, card.instanceId) : null;
                    const tokenDef: CardDefinition | null =
                      card?.isToken && card.tokenOverride
                        ? {
                            id: 'TOKEN',
                            name: card.tokenOverride.name,
                            category: 'CHARACTER',
                            alignment: card.tokenOverride.alignment,
                            element: card.tokenOverride.element,
                            level: 1,
                            baseAtk: card.tokenOverride.atk,
                            baseDef: card.tokenOverride.def,
                            rarity: 'N',
                            maxCopies: 1,
                            tags: ['TOKEN'],
                            lore: 'Token triệu hồi đặc biệt.',
                            effectText: 'Token triệu hồi trên sân.',
                            artPrompt: 'spirit token',
                          }
                        : null;
                    const renderDef = def ?? tokenDef;

                    const canDragAttack = canQuickAttackCard(card);
                    const canSwitchToDef = canSwitchToDefCard(card);
                    const isHoveringDef = dragArrow?.attackerId === id && dragArrow.hoverToDefense;

                    return (
                      <div
                        key={`me_m_${idx}`}
                        className={`w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] xl:w-[96px] xl:h-[96px] rounded-xl border-2 flex items-center justify-center transition ${
                          isHoveringDef
                            ? 'border-sky-400 ring-2 ring-sky-400 bg-sky-950/40'
                            : attackingSourceId === id
                              ? 'border-rose-400 ring-2 ring-rose-500 bg-rose-950/35'
                              : selectedFieldId === id
                                ? 'border-amber-300 ring-2 ring-amber-400/60 bg-amber-950/35'
                                : canDragAttack
                                  ? 'border-amber-400/75 bg-amber-950/20'
                                  : canSwitchToDef
                                    ? 'border-sky-400/60 bg-sky-950/20'
                                    : 'border-amber-500/35 bg-black/40'
                        }`}
                      >
                        {locked && !card && <Lock className="w-5 h-5 text-rose-400/70" />}
                        {card && renderDef && (
                          <CardFrame3D
                            card={renderDef}
                            size="board"
                            landscape={card.position !== 'FACE_UP_ATK'}
                            effectiveAtk={st?.atk}
                            effectiveDef={st?.def}
                            badgeText={card.position === 'FACE_DOWN_DEF' ? 'Úp' : undefined}
                            onPointerDown={(e) => {
                              if ((!canDragAttack && !canSwitchToDef) || e.button !== 0) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const cx = rect.left + rect.width / 2;
                              const cy = rect.top + rect.height / 2;
                              setDragArrow({
                                attackerId: card.instanceId,
                                startX: cx,
                                startY: cy,
                                pointerStartY: e.clientY,
                                curX: e.clientX,
                                curY: e.clientY,
                                moved: false,
                                canAttack: canDragAttack,
                                canToDefense: canSwitchToDef,
                                hoverTargetId: null,
                                hoverDirect: false,
                                hoverToDefense: false,
                              });
                            }}
                            onHover={() => inspectCard(card)}
                            onHoverEnd={clearInspect}
                            onClick={() => {
                              if (justDraggedRef.current) {
                                justDraggedRef.current = false;
                                return;
                              }
                              togglePinInspect(card);
                              setSelectedFieldId((prev) => (prev === card.instanceId ? null : card.instanceId));
                              setSelectedHandId(null);
                              if (canDragAttack) {
                                setAttackingSourceId((prev) => (prev === card.instanceId ? null : card.instanceId));
                              } else {
                                setAttackingSourceId(null);
                              }
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT WING: Your Spell/Trap + Field + GY/Banished/Deck */}
            <div className="hidden md:flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-black/35 border border-emerald-500/20 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">
                Phép / Bẫy Bạn
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {me.spellTrapZones.map((id, idx) => {
                  const card = id ? (gameState.cards[id] as CardInstance | undefined) : undefined;
                  const def = card ? getCardDef(card.cardId) : undefined;
                  return (
                    <div
                      key={`me_st_${idx}`}
                      className={`w-[54px] sm:w-[60px] aspect-[5/7] rounded-lg border flex items-center justify-center ${
                        selectedFieldId === id
                          ? 'border-amber-300 ring-2 ring-amber-400/60'
                          : 'border-emerald-500/25 bg-black/40'
                      }`}
                    >
                      {card && def && (
                        <CardFrame3D
                          card={def}
                          size="board"
                          badgeText={card.position === 'FACE_DOWN' ? 'Úp' : undefined}
                          onHover={() => inspectCard(card)}
                          onHoverEnd={clearInspect}
                          onClick={() => {
                            togglePinInspect(card);
                            setSelectedFieldId((prev) => (prev === card.instanceId ? null : card.instanceId));
                            setSelectedHandId(null);
                          }}
                        />
                      )}
                    </div>
                  );
                })}

                {/* My Field Zone in 6th cell */}
                <div className="w-[54px] sm:w-[60px] aspect-[5/7] rounded-lg border border-emerald-500/35 bg-black/40 flex items-center justify-center text-[8px] text-emerald-300/50">
                  {me.fieldZone && gameState.cards[me.fieldZone] && !('hidden' in gameState.cards[me.fieldZone]!) ? (
                    (() => {
                      const fc = gameState.cards[me.fieldZone!] as CardInstance;
                      const fd = getCardDef(fc.cardId);
                      return fd ? (
                        <CardFrame3D
                          card={fd}
                          size="board"
                          onHover={() => inspectCard(fc)}
                          onHoverEnd={clearInspect}
                          onClick={() => {
                            togglePinInspect(fc);
                            setSelectedFieldId((prev) => (prev === fc.instanceId ? null : fc.instanceId));
                          }}
                        />
                      ) : null;
                    })()
                  ) : (
                    <span>Trận Đồ</span>
                  )}
                </div>
              </div>

              <div className="w-full grid grid-cols-2 gap-1 text-[9px]">
                <button
                  onClick={() => setGyModal({ title: 'Âm Phủ Của Bạn', ids: me.graveyard })}
                  className="py-1 rounded border border-amber-500/30 bg-black/50 font-semibold hover:border-amber-400 cursor-pointer"
                >
                  Âm Phủ ({me.graveyard.length})
                </button>
                <button
                  onClick={() => setGyModal({ title: 'Phong Ấn', ids: me.banished })}
                  className="py-1 rounded border border-purple-500/30 bg-black/50 font-semibold text-purple-200 hover:border-purple-400 cursor-pointer"
                >
                  Phong Ấn ({me.banished.length})
                </button>
              </div>
            </div>
          </div>

          {/* Context Action Bar for Selected Hand / Field Card */}
          {(selectedHandCard || selectedFieldCard) && !gameState.pendingPrompt && (
            <div className="relative z-20 mx-auto mb-1 px-3 py-1.5 rounded-xl bg-[#1b120e]/95 border border-amber-400/50 flex items-center gap-2 shadow-xl text-xs shrink-0">
              {selectedHandCard && !('hidden' in selectedHandCard) && (() => {
                const def = getCardDef(selectedHandCard.cardId);
                if (!def) return null;
                const canSpecial =
                  castState && getCardEffect(def.id)?.canSpecialSummonFromHand?.(castState, selectedHandCard);
                return (
                  <>
                    <span className="font-bold text-amber-200 mr-1">{def.name}:</span>
                    {def.category === 'CHARACTER' && isMyTurn && isMainPhase && (
                      <>
                        <button
                          onClick={() => handleSummonFromHand(selectedHandCard, false)}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold cursor-pointer"
                        >
                          Triệu Hồi Công
                        </button>
                        <button
                          onClick={() => handleSummonFromHand(selectedHandCard, true)}
                          className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 text-amber-100 font-semibold cursor-pointer"
                        >
                          Đặt Úp Thủ
                        </button>
                        {canSpecial && (
                          <button
                            onClick={() => {
                              sendGameAction({ type: 'SPECIAL_SUMMON', instanceId: selectedHandCard.instanceId });
                              setSelectedHandId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer"
                          >
                            Triệu Hồi Đặc Biệt
                          </button>
                        )}
                      </>
                    )}
                    {def.category === 'SPELL' && (
                      <>
                        <button
                          onClick={() => {
                            if (def.id === 'SPELL_002' && (me.extraDeck?.length ?? 0) > 0) {
                              sendGameAction({ type: 'ACTIVATE_SPELL', instanceId: selectedHandCard.instanceId });
                            } else {
                              sendGameAction({ type: 'ACTIVATE_SPELL', instanceId: selectedHandCard.instanceId });
                            }
                            setSelectedHandId(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                        >
                          Kích Hoạt Phép
                        </button>
                        {isMyTurn && isMainPhase && def.subType === 'QUICK_PLAY' && (
                          <button
                            onClick={() => {
                              sendGameAction({ type: 'SET_SPELL_TRAP', instanceId: selectedHandCard.instanceId });
                              setSelectedHandId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 text-amber-100 font-semibold cursor-pointer"
                          >
                            Đặt Úp
                          </button>
                        )}
                      </>
                    )}
                    {def.category === 'TRAP' && isMyTurn && isMainPhase && (
                      <button
                        onClick={() => {
                          sendGameAction({ type: 'SET_SPELL_TRAP', instanceId: selectedHandCard.instanceId });
                          setSelectedHandId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-bold cursor-pointer"
                      >
                        Đặt Úp Bẫy
                      </button>
                    )}
                  </>
                );
              })()}

              {selectedFieldCard && !('hidden' in selectedFieldCard) && (() => {
                const def = getCardDef(selectedFieldCard.cardId);
                if (!def) return null;
                const canAttackNow =
                  isMyTurn &&
                  gameState.phase === 'BATTLE' &&
                  gameState.turnNumber > 1 &&
                  selectedFieldCard.position === 'FACE_UP_ATK' &&
                  selectedFieldCard.attacksRemaining > 0;
                const hasEffect = Boolean(getCardEffect(def.id)?.onActivate);

                return (
                  <>
                    <span className="font-bold text-amber-200 mr-1">{def.name}:</span>
                    {canAttackNow && (
                      <button
                        onClick={() => {
                          setAttackingSourceId(selectedFieldCard.instanceId);
                          setSelectedFieldId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Swords className="w-3.5 h-3.5" /> Tấn Công
                      </button>
                    )}
                    {isMyTurn && isMainPhase && selectedFieldCard.zone === 'MONSTER_ZONE' && (
                      <>
                        {selectedFieldCard.position === 'FACE_DOWN_DEF' ? (
                          <button
                            onClick={() => {
                              sendGameAction({ type: 'FLIP_SUMMON', instanceId: selectedFieldCard.instanceId });
                              setSelectedFieldId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-bold cursor-pointer"
                          >
                            Lật Triệu Hồi
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              sendGameAction({ type: 'CHANGE_POSITION', instanceId: selectedFieldCard.instanceId });
                              setSelectedFieldId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" /> Đổi Tư Thế
                          </button>
                        )}
                      </>
                    )}
                    {selectedFieldCard.zone === 'SPELL_TRAP_ZONE' && selectedFieldCard.position === 'FACE_DOWN' && (
                      <button
                        onClick={() => {
                          sendGameAction({
                            type: def.category === 'TRAP' ? 'ACTIVATE_TRAP' : 'ACTIVATE_SPELL',
                            instanceId: selectedFieldCard.instanceId,
                          });
                          setSelectedFieldId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                      >
                        Kích Hoạt
                      </button>
                    )}
                    {hasEffect && selectedFieldCard.position !== 'FACE_DOWN' && selectedFieldCard.position !== 'FACE_DOWN_DEF' && (
                      <button
                        onClick={() => {
                          sendGameAction({ type: 'ACTIVATE_EFFECT', instanceId: selectedFieldCard.instanceId });
                          setSelectedFieldId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Hiệu Ứng
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Bottom Player Hand + HP Bar */}
          <div className="relative z-20 px-3 py-1.5 bg-gradient-to-t from-black via-[#130d0a]/95 to-transparent border-t border-amber-500/20 flex items-center justify-between gap-3 shrink-0">
            <LpBar
              name={me.displayName}
              usernameTag={myUsernameTag}
              lp={me.lp}
              tone="me"
              subText={`Bộ: ${me.deckCount} • Huyền Giới: ${me.extraDeckCount} • Triệu hồi: ${me.normalSummonsRemaining}`}
            />

            <div className="flex-1 flex items-center justify-center gap-1.5 overflow-x-auto py-0.5">
              {me.hand.map((id) => {
                const card = gameState.cards[id];
                if (!card || 'hidden' in card) return null;
                const def = getCardDef(card.cardId);
                if (!def) return null;
                return (
                  <CardFrame3D
                    key={id}
                    card={def}
                    size="board"
                    selected={selectedHandId === id}
                    onHover={() => inspectCard(card)}
                    onHoverEnd={clearInspect}
                    onClick={() => {
                      togglePinInspect(card);
                      setSelectedHandId((prev) => (prev === id ? null : id));
                      setSelectedFieldId(null);
                      setAttackingSourceId(null);
                    }}
                  />
                );
              })}
            </div>
          </div>
        </main>

        {/* Right Sidebar: Duel Log */}
        <aside className="hidden lg:flex flex-col h-full p-2.5 border-l border-amber-500/15 bg-[#100b09]/90 overflow-hidden">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-2">
            Nhật Ký Giao Tranh
          </h3>
          <div className="flex-1 overflow-y-auto space-y-1.5 text-[11px] pr-1">
            {[...gameState.log].reverse().map((entry) => (
              <div
                key={entry.id}
                className="p-2 rounded-lg bg-black/40 border border-amber-500/10 text-amber-100/85 leading-snug"
              >
                <span className="text-[9px] font-mono text-amber-400/75 mr-1">[L{entry.turn}]</span>
                {entry.message}
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Modals */}
      {tributeTargetCard && (
        <TributeModal
          targetCard={tributeTargetCard.def}
          requiredTributes={tributeTargetCard.required}
          candidates={myMonstersList}
          onCancel={() => setTributeTargetCard(null)}
          onConfirm={(tributeIds) => {
            sendGameAction({
              type: tributeTargetCard.setFaceDown ? 'SET_MONSTER' : 'NORMAL_SUMMON',
              instanceId: tributeTargetCard.instanceId,
              tributeInstanceIds: tributeIds,
            });
            setTributeTargetCard(null);
          }}
        />
      )}

      <ChainPromptModal
        state={gameState}
        myPlayerId={myPlayerId}
        eligibleCards={eligibleChainCards}
        onActivate={handleChainCardActivate}
        onPass={() => sendGameAction({ type: 'CHAIN_PASS' })}
      />

      <DiscardLimitModal
        state={gameState}
        myPlayerId={myPlayerId}
        onConfirm={(selectedIds) => sendGameAction({ type: 'RESPOND_PROMPT', selectedIds })}
      />

      <BattleReplayModal
        state={gameState}
        myPlayerId={myPlayerId}
        oppId={oppId}
        onSelect={(targetInstanceId) =>
          sendGameAction({ type: 'BATTLE_REPLAY_CHOICE', targetInstanceId })
        }
      />

      {gyModal && (
        <GraveyardModal
          title={gyModal.title}
          cardIds={gyModal.ids}
          cards={gameState.cards}
          onClose={() => setGyModal(null)}
          onInspect={(def) => {
            setInspectedDef(def);
            setInspectedStats({});
          }}
        />
      )}

      <GameOverModal
        state={gameState}
        myPlayerId={myPlayerId}
        mode={mode}
        rematchVotes={roomState?.rematchVotes ?? []}
        onRematch={() => {
          if (mode === 'PVP') {
            requestRematch();
          } else {
            const name = getEffectiveDisplayName();
            startSoloMatch(name, getActiveDeck());
          }
        }}
        onLeave={() => {
          if (mode === 'PVP') leavePvp();
          navigate('/');
        }}
      />
      <HowToPlayModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
