export type ElementType = 'KIM' | 'MOC' | 'THUY' | 'HOA' | 'THO' | 'THAN' | 'MA';
export type Alignment = 'THIEN' | 'TRUNG_LAP' | 'AC';
export type CardCategory = 'CHARACTER' | 'EXTRA_CHARACTER' | 'SPELL' | 'TRAP';
export type SpellSubType = 'NORMAL' | 'QUICK_PLAY' | 'CONTINUOUS' | 'EQUIP' | 'FIELD';
export type TrapSubType = 'NORMAL' | 'CONTINUOUS' | 'COUNTER';
export type Rarity = 'N' | 'R' | 'SR' | 'UR' | 'SSR';

export type EffectTrigger =
  | 'ON_SUMMON'           // Khi triệu hồi thành công
  | 'ON_FLIP'             // Khi lật ngửa từ thế úp
  | 'ON_ATTACK_DECLARE'   // Khi tuyên bố tấn công
  | 'ON_BEING_ATTACKED'   // Khi bị nhắm làm mục tiêu tấn công
  | 'ON_DAMAGE_CALC'      // Trong bước tính sát thương
  | 'ON_DESTROY_ENEMY'    // Khi tiêu diệt bài địch trong giao tranh
  | 'ON_DESTROYED'        // Khi bản thân bị phá hủy
  | 'ON_LEAVE_FIELD'      // Khi rời khỏi sân
  | 'ON_SEND_TO_GY'       // Khi xuống Âm Phủ
  | 'IGNITION'            // Chủ động kích hoạt ở Main Phase (Tốc độ 1)
  | 'QUICK_EFFECT'        // Hiệu ứng nhanh (Tốc độ 2, dùng được ở lượt địch)
  | 'HAND_TRAP'           // Kích hoạt từ trên tay để phản ứng (Tốc độ 2)
  | 'CONTINUOUS_AURA'     // Hiệu ứng duy trì khi ngửa trên sân
  | 'ON_PHASE_START'      // Đầu Standby / End Phase
  | 'ON_OPPONENT_ACTION'; // Kích hoạt bẫy khi đối thủ triệu hồi / dùng phép / gây sát thương

export interface CardDefinition {
  id: string;                 // VD: "CHAR_001", "EXTRA_001", "SPELL_001", "TRAP_001", "FIELD_001"
  name: string;
  category: CardCategory;
  subType?: SpellSubType | TrapSubType;
  alignment?: Alignment;
  element?: ElementType;
  level?: number;             // 1 - 10 sao (chỉ áp dụng cho CHARACTER / EXTRA_CHARACTER)
  baseAtk?: number;
  baseDef?: number;
  rarity: Rarity;
  maxCopies: 1 | 3;           // 1 cho Thần Thoại / Giới Hạn, 3 cho bài thường
  tags: string[];             // VD: ["TU_BAT_TU", "ANH_HUNG", "DANH_TUONG", "YEU_MA", "LINH_THU"]
  fusionMaterials?: string;   // Mô tả điều kiện Hợp Bích (cho EXTRA_CHARACTER)
  lore: string;               // Tích cổ ngắn gọn
  effectText: string;         // Mô tả hiệu ứng rõ ràng cho người chơi
  artPrompt: string;          // Mô tả tiếng Anh phục vụ script sinh ảnh AI hàng loạt
}

export type ZoneType =
  | 'DECK'
  | 'EXTRA_DECK'
  | 'HAND'
  | 'MONSTER_ZONE'
  | 'SPELL_TRAP_ZONE'
  | 'FIELD_ZONE'
  | 'GRAVEYARD'
  | 'BANISHED';

export type BattlePosition =
  | 'FACE_UP_ATK'
  | 'FACE_UP_DEF'
  | 'FACE_DOWN_DEF'
  | 'FACE_UP'
  | 'FACE_DOWN';

export interface StatModifier {
  id: string;
  sourceInstanceId: string;
  atkDelta: number;
  defDelta: number;
  expiresAt?: 'END_OF_TURN' | 'END_OF_DAMAGE_STEP' | 'PERMANENT' | 'WHILE_SOURCE_FACE_UP';
}

export interface TokenOverride {
  name: string;
  element: ElementType;
  alignment: Alignment;
  atk: number;
  def: number;
}

export interface CardInstance {
  instanceId: string;
  cardId: string;
  ownerId: string;
  controllerId: string;
  zone: ZoneType;
  slotIndex?: number;
  position: BattlePosition;
  turnPlacedOnField: number;
  hasAttackedThisTurn: boolean;
  attacksRemaining: number;
  hasChangedPositionThisTurn: boolean;
  isNegated: boolean;
  negatedUntilTurn?: number;
  cannotAttackTurns: number;
  cannotDirectAttack?: boolean;
  cannotChangePosition: boolean;
  cannotChangePositionTurns?: number;
  cannotBeTributed: boolean;
  cannotBeTargeted?: boolean;
  piercing?: boolean;
  alignmentOverride?: Alignment;
  counters: Record<string, number>;
  equippedToInstanceId?: string;
  attachedInstanceIds: string[];
  modifiers: StatModifier[];
  isToken?: boolean;
  tokenOverride?: TokenOverride;
  protectionUsedThisTurn?: boolean;
  battleDestroyImmuneUsedThisTurn?: boolean;
  destroyedByEffectThisTurn?: boolean;
  /** Temporary link IDs (e.g., Đại Bàng Tinh tạm phong ấn bài địch, Ma Bóng Đè khóa mục tiêu) */
  linkedInstanceIds?: string[];
}

export interface DeckList {
  id: string;
  name: string;
  mainDeck: string[];
  extraDeck: string[];
  updatedAt?: number;
}

export interface DeckValidationResult {
  valid: boolean;
  errors: string[];
}
