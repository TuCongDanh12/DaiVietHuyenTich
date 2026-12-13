export type GameAction =
  | {
      type: 'ADVANCE_PHASE';
      playerId: string;
    }
  | {
      type: 'END_TURN';
      playerId: string;
    }
  | {
      type: 'NORMAL_SUMMON';
      playerId: string;
      instanceId: string;
      tributeInstanceIds?: string[];
      slotIndex?: number;
    }
  | {
      type: 'SET_MONSTER';
      playerId: string;
      instanceId: string;
      tributeInstanceIds?: string[];
      slotIndex?: number;
    }
  | {
      type: 'FLIP_SUMMON';
      playerId: string;
      instanceId: string;
    }
  | {
      type: 'CHANGE_POSITION';
      playerId: string;
      instanceId: string;
    }
  | {
      type: 'SPECIAL_SUMMON';
      playerId: string;
      instanceId: string;
      position?: 'FACE_UP_ATK' | 'FACE_UP_DEF';
      tributeInstanceIds?: string[];
      slotIndex?: number;
    }
  | {
      type: 'FUSION_SUMMON';
      playerId: string;
      spellInstanceId: string;
      extraCardInstanceId: string;
      materialInstanceIds: string[];
      slotIndex?: number;
    }
  | {
      type: 'ACTIVATE_SPELL';
      playerId: string;
      instanceId: string;
      targetInstanceIds?: string[];
      discardInstanceIds?: string[];
      slotIndex?: number;
      choice?: string;
    }
  | {
      type: 'SET_SPELL_TRAP';
      playerId: string;
      instanceId: string;
      slotIndex?: number;
    }
  | {
      type: 'ACTIVATE_TRAP';
      playerId: string;
      instanceId: string;
      targetInstanceIds?: string[];
      choice?: string;
    }
  | {
      type: 'ACTIVATE_EFFECT';
      playerId: string;
      instanceId: string;
      effectId?: string;
      targetInstanceIds?: string[];
      tributeInstanceIds?: string[];
      discardInstanceIds?: string[];
      choice?: string;
    }
  | {
      type: 'DECLARE_ATTACK';
      playerId: string;
      attackerInstanceId: string;
      targetInstanceId: string | null;
    }
  | {
      type: 'QUICK_ATTACK';
      playerId: string;
      attackerInstanceId: string;
      targetInstanceId: string | null;
    }
  | {
      type: 'BATTLE_REPLAY_CHOICE';
      playerId: string;
      targetInstanceId: string | null | 'CANCEL';
    }
  | {
      type: 'CHAIN_PASS';
      playerId: string;
    }
  | {
      type: 'RESPOND_PROMPT';
      playerId: string;
      selectedIds?: string[];
      choice?: string;
    }
  | {
      type: 'SURRENDER';
      playerId: string;
    };
