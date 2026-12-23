import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  Clock,
  Smile,
  Hand,
  Heart,
  Briefcase,
  Package,
  Leaf,
  X,
} from 'lucide-react';

export interface EmojiItem {
  char: string;
  name: string;
  keywords: string[];
}

export interface EmojiCategory {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  emojis: EmojiItem[];
}

const RECENT_EMOJIS_STORAGE_KEY = 'chatsapp_recent_emojis';
const MAX_RECENT_EMOJIS = 24;

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Carinhas',
    icon: Smile,
    emojis: [
      { char: '😀', name: 'Sorriso largo', keywords: ['feliz', 'alegre', 'sorriso', 'ola'] },
      { char: '😃', name: 'Sorridente', keywords: ['feliz', 'animado', 'sorriso'] },
      { char: '😄', name: 'Rindo feliz', keywords: ['feliz', 'riso', 'sorriso'] },
      { char: '😁', name: 'Sorriso aberto', keywords: ['dentes', 'feliz', 'otimo'] },
      { char: '😊', name: 'Sorriso doce', keywords: ['obrigado', 'gentil', 'feliz', 'carinho'] },
      { char: '☺️', name: 'Corado', keywords: ['feliz', 'agradecido', 'fofo'] },
      { char: '🙂', name: 'Leve sorriso', keywords: ['ok', 'sim', 'bom'] },
      { char: '😉', name: 'Piscadela', keywords: ['piscando', 'combinado', 'dica'] },
      { char: '😍', name: 'Olhos de coração', keywords: ['amor', 'amei', 'lindo', 'perfeito'] },
      { char: '🥰', name: 'Apaixonado', keywords: ['amor', 'carinho', 'obrigado', 'amei'] },
      { char: '😘', name: 'Beijo', keywords: ['beijo', 'carinho', 'amor'] },
      { char: '🤗', name: 'Abraço', keywords: ['abraco', 'acolhedor', 'bemvindo'] },
      { char: '🤩', name: 'Deslumbrado', keywords: ['uau', 'incrivel', 'estrela', 'top'] },
      { char: '🥳', name: 'Festa', keywords: ['parabens', 'comemorar', 'aniversario', 'sucesso'] },
      { char: '😎', name: 'Estiloso', keywords: ['oculos', 'top', 'show', 'tranquilo'] },
      { char: '😂', name: 'Rindo muito', keywords: ['kkk', 'rsrs', 'engracado', 'risada'] },
      { char: '🤣', name: 'Rolando de rir', keywords: ['kkk', 'gargalhada', 'engracado'] },
      { char: '😅', name: 'Suando frio', keywords: ['alivio', 'opa', 'desculpa', 'nervoso'] },
      { char: '😌', name: 'Aliviado', keywords: ['paz', 'tranquilo', 'calma'] },
      { char: '😇', name: 'Anjinho', keywords: ['obrigado', 'bencao', 'inocente'] },
      { char: '😋', name: 'Delícia', keywords: ['gostoso', 'sabor', 'comida'] },
      { char: '😜', name: 'Brincalhão', keywords: ['lingua', 'brincadeira'] },
      { char: '🤔', name: 'Pensando', keywords: ['duvida', 'pensativo', 'analise'] },
      { char: '🤨', name: 'Desconfiado', keywords: ['serio', 'duvida', 'estranho'] },
      { char: '🧐', name: 'Avaliando', keywords: ['detalhe', 'analisar', 'ver'] },
      { char: '😐', name: 'Neutro', keywords: ['serio', 'indiferente'] },
      { char: '😑', name: 'Sem expressão', keywords: ['serio', 'cansado'] },
      { char: '🙄', name: 'Revirando olhos', keywords: ['paciencia', 'nossa'] },
      { char: '😮', name: 'Surpreso', keywords: ['uau', 'chocado', 'nossa'] },
      { char: '😲', name: 'Espantado', keywords: ['surpresa', 'uau'] },
      { char: '😳', name: 'Envergonhado', keywords: ['vergonha', 'opa', 'surpreso'] },
      { char: '🥺', name: 'Por favor', keywords: ['pedido', 'carinha', 'fofo'] },
      { char: '😢', name: 'Triste', keywords: ['chorando', 'pena', 'desculpa'] },
      { char: '😭', name: 'Chorando muito', keywords: ['triste', 'pena', 'emocionado'] },
      { char: '😔', name: 'Pensativo triste', keywords: ['desculpa', 'chateado', 'pena'] },
      { char: '😞', name: 'Desapontado', keywords: ['triste', 'pena'] },
      { char: '😓', name: 'Desanimado', keywords: ['cansado', 'suor', 'dificil'] },
      { char: '😩', name: 'Exausto', keywords: ['cansado', 'socorro'] },
      { char: '😤', name: 'Indignado', keywords: ['bravo', 'determinado'] },
      { char: '😡', name: 'Bravo', keywords: ['raiva', 'irritado', 'bravo'] },
      { char: '🤯', name: 'Explodiu a mente', keywords: ['uau', 'incrivel', 'chocado'] },
      { char: '😴', name: 'Dormindo', keywords: ['sono', 'boa noite', 'descanso'] },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestos',
    icon: Hand,
    emojis: [
      { char: '👍', name: 'Joinha', keywords: ['ok', 'sim', 'legal', 'certo', 'concordo', 'obrigado'] },
      { char: '👎', name: 'Negativo', keywords: ['nao', 'ruim', 'discordo'] },
      { char: '👌', name: 'Perfeito', keywords: ['ok', 'certo', 'otimo', 'top'] },
      { char: '🤌', name: 'Caprichado', keywords: ['perfeito', 'excelente'] },
      { char: '✌️', name: 'Paz e amor', keywords: ['vitoria', 'paz', 'combinado'] },
      { char: '🤞', name: 'Dedos cruzados', keywords: ['sorte', 'tomara', 'torcida'] },
      { char: '🤝', name: 'Acordo', keywords: ['fechado', 'parceria', 'negocio', 'combinado', 'aperto de mao'] },
      { char: '🙏', name: 'Por favor / Obrigado', keywords: ['obrigado', 'gratidao', 'por favor', 'amem', 'valeu'] },
      { char: '👏', name: 'Palmas', keywords: ['parabens', 'aplausos', 'otimo', 'bravo'] },
      { char: '🙌', name: 'Mãos para cima', keywords: ['comemorar', 'sucesso', 'gracas', 'oba'] },
      { char: '💪', name: 'Força', keywords: ['foco', 'biceps', 'vamos', 'sucesso', 'garra'] },
      { char: '👋', name: 'Tchau / Olá', keywords: ['oi', 'ola', 'tchau', 'acenar', 'bemvindo'] },
      { char: '🤙', name: 'Fala / Tranquilo', keywords: ['valeu', 'show', 'liga', 'tranquilo'] },
      { char: '🫶', name: 'Coração com mãos', keywords: ['amor', 'gratidao', 'carinho', 'obrigado'] },
      { char: '👆', name: 'Apontando acima', keywords: ['cima', 'aqui', 'atencao', 'veja'] },
      { char: '👇', name: 'Apontando abaixo', keywords: ['baixo', 'link', 'aqui', 'veja', 'confira'] },
      { char: '👉', name: 'Apontando direita', keywords: ['direita', 'proximo', 'clique', 'aqui'] },
      { char: '👈', name: 'Apontando esquerda', keywords: ['esquerda', 'voltar', 'aqui'] },
      { char: '✋', name: 'Pare / Oi', keywords: ['mao', 'pare', 'atencao'] },
      { char: '👊', name: 'Soco amigo', keywords: ['tamo junto', 'forca', 'parceiro'] },
      { char: '✊', name: 'Punho', keywords: ['forca', 'apoio'] },
      { char: '✍️', name: 'Escrevendo', keywords: ['assinando', 'anotar', 'contrato', 'pedido'] },
      { char: '🙋', name: 'Levantando mão', keywords: ['eu', 'duvida', 'ajuda'] },
      { char: '🤦', name: 'Mão no rosto', keywords: ['opa', 'esqueci', 'erro'] },
      { char: '🤷', name: 'Tanto faz', keywords: ['nao sei', 'talvez'] },
      { char: '👀', name: 'Olhos atentos', keywords: ['olhando', 'atencao', 'confira', 'novidade'] },
    ],
  },
  {
    id: 'hearts',
    label: 'Corações',
    icon: Heart,
    emojis: [
      { char: '❤️', name: 'Coração vermelho', keywords: ['amor', 'amei', 'obrigado', 'carinho'] },
      { char: '🧡', name: 'Coração laranja', keywords: ['amor', 'carinho', 'energia'] },
      { char: '💛', name: 'Coração amarelo', keywords: ['amor', 'amizade', 'luz'] },
      { char: '💚', name: 'Coração verde', keywords: ['whatsapp', 'esperanca', 'saude', 'amor'] },
      { char: '💙', name: 'Coração azul', keywords: ['confianca', 'azul', 'amor'] },
      { char: '💜', name: 'Coração roxo', keywords: ['amor', 'roxo', 'carinho'] },
      { char: '🤍', name: 'Coração branco', keywords: ['paz', 'puro', 'amor'] },
      { char: '🖤', name: 'Coração preto', keywords: ['amor', 'elegante'] },
      { char: '💖', name: 'Coração brilhante', keywords: ['amor', 'brilho', 'especial'] },
      { char: '💕', name: 'Dois corações', keywords: ['amor', 'carinho'] },
      { char: '✅', name: 'Check verde', keywords: ['ok', 'confirmado', 'aprovado', 'feito', 'pago', 'sim'] },
      { char: '✔️', name: 'Verificado', keywords: ['ok', 'certo', 'feito', 'confirmado'] },
      { char: '❌', name: 'X vermelho', keywords: ['nao', 'erro', 'cancelado', 'indisponivel'] },
      { char: '⚠️', name: 'Alerta', keywords: ['atencao', 'aviso', 'importante', 'cuidado'] },
      { char: '❗', name: 'Exclamação', keywords: ['urgente', 'atencao', 'importante'] },
      { char: '❓', name: 'Interrogação', keywords: ['duvida', 'pergunta'] },
      { char: 'ℹ️', name: 'Informação', keywords: ['info', 'detalhes', 'ajuda'] },
      { char: '🔴', name: 'Círculo vermelho', keywords: ['vermelho', 'urgente', 'ponto'] },
      { char: '🟡', name: 'Círculo amarelo', keywords: ['amarelo', 'pendente', 'atencao'] },
      { char: '🟢', name: 'Círculo verde', keywords: ['verde', 'online', 'disponivel', 'ok'] },
      { char: '🔵', name: 'Círculo azul', keywords: ['azul', 'info'] },
      { char: '⭐', name: 'Estrela', keywords: ['avaliacao', 'nota', 'destaque', 'favorito'] },
      { char: '🌟', name: 'Estrela brilhante', keywords: ['destaque', 'especial', 'vip', 'qualidade'] },
      { char: '✨', name: 'Brilhos', keywords: ['novo', 'limpo', 'destaque', 'promocao', 'especial'] },
      { char: '🔥', name: 'Fogo', keywords: ['promocao', 'oferta', 'top', 'quente', 'imperdivel'] },
      { char: '💯', name: 'Cem por cento', keywords: ['perfeito', 'total', 'top', 'garantido'] },
      { char: '🎉', name: 'Confete', keywords: ['parabens', 'festa', 'sucesso', 'promocao'] },
      { char: '🎊', name: 'Festa', keywords: ['comemoracao', 'alegria', 'parabens'] },
      { char: '🚀', name: 'Foguete', keywords: ['rapido', 'crescimento', 'lancamento', 'sucesso'] },
      { char: '➡️', name: 'Seta direita', keywords: ['proximo', 'link', 'ir', 'seguir'] },
      { char: '⬇️', name: 'Seta baixo', keywords: ['baixar', 'abaixo', 'clique'] },
      { char: '📌', name: 'Alfinete', keywords: ['importante', 'endereco', 'fixar', 'lembrete'] },
    ],
  },
  {
    id: 'business',
    label: 'Comercial',
    icon: Briefcase,
    emojis: [
      { char: '💰', name: 'Saco de dinheiro', keywords: ['valor', 'preco', 'pagamento', 'dinheiro', 'pix', 'venda'] },
      { char: '💵', name: 'Dinheiro', keywords: ['pagamento', 'valor', 'avista', 'reais', 'dinheiro'] },
      { char: '💳', name: 'Cartão de crédito', keywords: ['cartao', 'parcelamento', 'pagamento', 'credito', 'debito'] },
      { char: '🧾', name: 'Recibo / Nota', keywords: ['nota fiscal', 'comprovante', 'recibo', 'pix', 'pagamento'] },
      { char: '💲', name: 'Cifrão', keywords: ['preco', 'valor', 'orcamento', 'custo'] },
      { char: '🏷️', name: 'Etiqueta de preço', keywords: ['desconto', 'promocao', 'oferta', 'preco'] },
      { char: '📄', name: 'Documento', keywords: ['pdf', 'contrato', 'proposta', 'orcamento', 'arquivo'] },
      { char: '📋', name: 'Prancheta', keywords: ['lista', 'orcamento', 'pedido', 'cadastro'] },
      { char: '📊', name: 'Gráfico', keywords: ['relatorio', 'resultado', 'vendas', 'meta'] },
      { char: '📈', name: 'Crescimento', keywords: ['lucro', 'vendas', 'aumento', 'sucesso'] },
      { char: '📅', name: 'Calendário', keywords: ['agenda', 'data', 'agendamento', 'horario', 'prazo'] },
      { char: '⏰', name: 'Despertador', keywords: ['hora', 'prazo', 'urgente', 'lembrete', 'horario'] },
      { char: '🕐', name: 'Relógio', keywords: ['horario', 'atendimento', 'aberto', 'espera'] },
      { char: '📞', name: 'Telefone', keywords: ['ligar', 'contato', 'numero', 'ligacao'] },
      { char: '📱', name: 'Celular', keywords: ['whatsapp', 'app', 'contato', 'mensagem'] },
      { char: '💬', name: 'Balão de fala', keywords: ['chat', 'mensagem', 'atendimento', 'suporte'] },
      { char: '📧', name: 'E-mail', keywords: ['email', 'contato', 'envio'] },
      { char: '📍', name: 'Localização', keywords: ['endereco', 'mapa', 'loja', 'onde', 'chegar'] },
      { char: '🏪', name: 'Loja', keywords: ['estabelecimento', 'empresa', 'unidade', 'retirada'] },
      { char: '🚚', name: 'Caminhão entrega', keywords: ['entrega', 'frete', 'envio', 'pedido', 'transporte'] },
      { char: '📦', name: 'Pacote / Caixa', keywords: ['pedido', 'produto', 'envio', 'estoque', 'entrega'] },
      { char: '🛒', name: 'Carrinho', keywords: ['compra', 'pedido', 'loja', 'checkout'] },
      { char: '🛍️', name: 'Sacola compras', keywords: ['compras', 'produto', 'presente', 'loja'] },
      { char: '🎁', name: 'Presente', keywords: ['brinde', 'bonus', 'promocao', 'oferta'] },
      { char: '🔑', name: 'Chave', keywords: ['pix', 'acesso', 'senha', 'chave'] },
      { char: '🔒', name: 'Cadeado', keywords: ['seguro', 'privacidade', 'garantia', 'protegido'] },
      { char: '🛡️', name: 'Escudo', keywords: ['garantia', 'seguranca', 'qualidade', 'protecao'] },
      { char: '🏆', name: 'Troféu', keywords: ['melhor', 'qualidade', 'premio', 'campeao'] },
      { char: '🎯', name: 'Alvo', keywords: ['meta', 'foco', 'objetivo', 'certo'] },
      { char: '💡', name: 'Ideia / Lâmpada', keywords: ['luz', 'dica', 'led', 'iluminacao', 'ideia', 'solucao'] },
      { char: '🔧', name: 'Chave inglesa', keywords: ['instalacao', 'manutencao', 'suporte', 'ajuste', 'tecnico'] },
      { char: '⚙️', name: 'Engrenagem', keywords: ['configuracao', 'sistema', 'servico', 'tecnico'] },
    ],
  },
  {
    id: 'objects',
    label: 'Objetos',
    icon: Package,
    emojis: [
      { char: '🚗', name: 'Carro', keywords: ['veiculo', 'auto', 'automotivo', 'farol'] },
      { char: '🏍️', name: 'Moto', keywords: ['motocicleta', 'veiculo', 'entrega'] },
      { char: '🏠', name: 'Casa', keywords: ['residencia', 'endereco', 'lar'] },
      { char: '☕', name: 'Café', keywords: ['bom dia', 'pausa', 'cafe'] },
      { char: '🍕', name: 'Pizza', keywords: ['comida', 'lanche', 'pedido'] },
      { char: '🍔', name: 'Hambúrguer', keywords: ['lanche', 'comida', 'pedido'] },
      { char: '🍰', name: 'Bolo', keywords: ['doce', 'aniversario', 'festa'] },
      { char: '🥂', name: 'Brinde', keywords: ['comemorar', 'sucesso', 'festa'] },
      { char: '📸', name: 'Câmera', keywords: ['foto', 'imagem', 'enviar foto'] },
      { char: '🎥', name: 'Vídeo', keywords: ['video', 'gravacao', 'call'] },
      { char: '🎧', name: 'Fone', keywords: ['audio', 'suporte', 'atendimento', 'musica'] },
      { char: '🎤', name: 'Microfone', keywords: ['audio', 'voz', 'gravar'] },
      { char: '💻', name: 'Notebook', keywords: ['computador', 'trabalho', 'site', 'sistema'] },
      { char: '🔗', name: 'Link', keywords: ['url', 'site', 'acesso', 'clicar'] },
      { char: '📝', name: 'Anotação', keywords: ['texto', 'dados', 'cadastro', 'formulario'] },
      { char: '⚡', name: 'Raio', keywords: ['energia', 'rapido', 'eletrico', 'led', 'agora'] },
      { char: '🔋', name: 'Bateria', keywords: ['energia', 'carga', 'eletrico'] },
      { char: '🔦', name: 'Lanterna', keywords: ['luz', 'iluminacao', 'led', 'foco'] },
      { char: '🎵', name: 'Música', keywords: ['som', 'audio', 'festa'] },
      { char: '💎', name: 'Diamante', keywords: ['premium', 'vip', 'exclusivo', 'qualidade'] },
      { char: '👑', name: 'Coroa', keywords: ['vip', 'melhor', 'destaque'] },
      { char: '🛎️', name: 'Sino recepção', keywords: ['atendimento', 'aviso', 'chamada'] },
      { char: '🔔', name: 'Notificação', keywords: ['sino', 'lembrete', 'aviso'] },
      { char: '🎉', name: 'Comemoração', keywords: ['festa', 'parabens', 'conquista'] },
    ],
  },
  {
    id: 'nature',
    label: 'Natureza',
    icon: Leaf,
    emojis: [
      { char: '☀️', name: 'Sol', keywords: ['bom dia', 'calor', 'verao', 'sol'] },
      { char: '🌤️', name: 'Sol com nuvens', keywords: ['tempo', 'dia', 'clima'] },
      { char: '🌙', name: 'Lua', keywords: ['boa noite', 'noite', 'descanso'] },
      { char: '🌈', name: 'Arco-íris', keywords: ['cores', 'alegria', 'esperanca'] },
      { char: '🌸', name: 'Flor', keywords: ['flor', 'carinho', 'primavera', 'linda'] },
      { char: '🌹', name: 'Rosa', keywords: ['flor', 'amor', 'especial'] },
      { char: '🌿', name: 'Folha', keywords: ['natureza', 'verde', 'natural'] },
      { char: '🍀', name: 'Trevo', keywords: ['sorte', 'prosperidade', 'boa sorte'] },
      { char: '🌊', name: 'Onda', keywords: ['mar', 'praia', 'agua'] },
      { char: '❄️', name: 'Neve', keywords: ['frio', 'gelado', 'ar condicionado'] },
      { char: '🐶', name: 'Cachorro', keywords: ['pet', 'animal', 'cao'] },
      { char: '🐱', name: 'Gato', keywords: ['pet', 'animal', 'gato'] },
      { char: '🦋', name: 'Borboleta', keywords: ['leve', 'beleza', 'transformacao'] },
      { char: '🐝', name: 'Abelha', keywords: ['trabalho', 'mel', 'ativo'] },
      { char: '🇧🇷', name: 'Brasil', keywords: ['brasil', 'br', 'nacional'] },
      { char: '🇺🇸', name: 'EUA', keywords: ['eua', 'usa', 'ingles'] },
    ],
  },
];

const ALL_EMOJIS_UNIQUE: EmojiItem[] = (() => {
  const seen = new Set<string>();
  const list: EmojiItem[] = [];
  for (const cat of EMOJI_CATEGORIES) {
    for (const item of cat.emojis) {
      if (!seen.has(item.char)) {
        seen.add(item.char);
        list.push(item);
      }
    }
  }
  return list;
})();

const EMOJI_NAME_BY_CHAR = new Map<string, string>(
  ALL_EMOJIS_UNIQUE.map((e) => [e.char, e.name])
);

export function loadRecentEmojis(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string' && x.length > 0)
      .slice(0, MAX_RECENT_EMOJIS);
  } catch {
    return [];
  }
}

export function saveRecentEmoji(char: string): string[] {
  const current = loadRecentEmojis();
  const next = [char, ...current.filter((e) => e !== char)].slice(0, MAX_RECENT_EMOJIS);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(RECENT_EMOJIS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignora erro de quota
    }
  }
  return next;
}

export function filterEmojisByQuery(query: string): EmojiItem[] {
  const normalized = query
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return [];
  return ALL_EMOJIS_UNIQUE.filter((item) => {
    const nameNorm = item.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (nameNorm.includes(normalized)) return true;
    return item.keywords.some((kw) =>
      kw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(normalized)
    );
  });
}

interface EmojiPickerPopoverProps {
  isOpen: boolean;
  darkMode: boolean;
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
  toggleButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  isOpen,
  darkMode,
  onSelectEmoji,
  onClose,
  toggleButtonRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('smileys');
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setRecentEmojis(loadRecentEmojis());
    setSearchQuery('');
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (toggleButtonRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, toggleButtonRef]);

  const searchResults = useMemo(
    () => filterEmojisByQuery(searchQuery),
    [searchQuery]
  );

  const visibleEmojis = useMemo(() => {
    if (searchQuery.trim()) return searchResults;
    if (activeCategoryId === 'recent') {
      return recentEmojis.map((char) => ({
        char,
        name: EMOJI_NAME_BY_CHAR.get(char) || char,
        keywords: [],
      }));
    }
    return (
      EMOJI_CATEGORIES.find((c) => c.id === activeCategoryId)?.emojis ||
      EMOJI_CATEGORIES[0].emojis
    );
  }, [activeCategoryId, recentEmojis, searchQuery, searchResults]);

  const handlePick = (char: string) => {
    const updatedRecents = saveRecentEmoji(char);
    setRecentEmojis(updatedRecents);
    onSelectEmoji(char);
  };

  if (!isOpen) return null;

  const activeCategoryLabel = searchQuery.trim()
    ? `Resultados (${searchResults.length})`
    : activeCategoryId === 'recent'
    ? 'Usados recentemente'
    : EMOJI_CATEGORIES.find((c) => c.id === activeCategoryId)?.label || 'Emojis';

  return (
    <div
      ref={containerRef}
      id="emoji-picker-popover"
      role="dialog"
      aria-label="Seletor de emojis"
      className={`absolute bottom-12 left-0 mb-2 z-50 w-[min(320px,calc(100vw-24px))] rounded-2xl border shadow-2xl overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-150 ${
        darkMode
          ? 'bg-[#233138] border-[#2e3b43] text-[#e9edef] shadow-black/60'
          : 'bg-white border-[#d1d7db] text-[#111b21] shadow-2xl'
      }`}
    >
      {/* Abas de Categorias */}
      <div
        className={`flex items-center justify-between px-1.5 pt-1.5 pb-1 border-b ${
          darkMode ? 'border-[#2e3b43] bg-[#1f2c33]' : 'border-[#e9edef] bg-[#f0f2f5]'
        }`}
      >
        <div className="flex items-center gap-0.5 flex-1">
          <button
            type="button"
            title="Recentes"
            aria-label="Recentes"
            onClick={() => {
              setSearchQuery('');
              setActiveCategoryId('recent');
            }}
            className={`flex-1 py-1.5 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              !searchQuery.trim() && activeCategoryId === 'recent'
                ? 'bg-[#00a884]/20 text-[#00a884]'
                : darkMode
                ? 'text-[#8696a0] hover:bg-[#2a3942] hover:text-[#e9edef]'
                : 'text-[#54656f] hover:bg-[#e9edef] hover:text-[#111b21]'
            }`}
          >
            <Clock className="w-4 h-4" />
          </button>
          {EMOJI_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isActive = !searchQuery.trim() && activeCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                title={cat.label}
                aria-label={cat.label}
                onClick={() => {
                  setSearchQuery('');
                  setActiveCategoryId(cat.id);
                }}
                className={`flex-1 py-1.5 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#00a884]/20 text-[#00a884]'
                    : darkMode
                    ? 'text-[#8696a0] hover:bg-[#2a3942] hover:text-[#e9edef]'
                    : 'text-[#54656f] hover:bg-[#e9edef] hover:text-[#111b21]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Fechar emojis"
          aria-label="Fechar emojis"
          className={`p-1.5 ml-0.5 rounded-lg transition-colors cursor-pointer ${
            darkMode
              ? 'text-[#8696a0] hover:bg-[#2a3942] hover:text-[#e9edef]'
              : 'text-[#54656f] hover:bg-[#e9edef] hover:text-[#111b21]'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Campo de Busca */}
      <div className="px-2.5 pt-2 pb-1.5">
        <div className="relative">
          <Search
            className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${
              darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
            }`}
          />
          <input
            ref={searchInputRef}
            id="emoji-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar emoji (ex: pix, sorriso, ok)..."
            className={`w-full pl-8 pr-7 py-1.5 rounded-lg text-xs border outline-none transition-colors ${
              darkMode
                ? 'bg-[#182229] border-[#2e3b43] text-[#e9edef] placeholder:text-[#8696a0] focus:border-[#00a884]'
                : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21] placeholder:text-[#54656f] focus:border-[#00a884]'
            }`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar pesquisa"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8696a0] hover:text-[#00a884] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Rótulo da categoria */}
      <div
        className={`px-3 py-1 text-[11px] font-medium ${
          darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
        }`}
      >
        {activeCategoryLabel}
      </div>

      {/* Grade de Emojis */}
      <div className="px-2 pb-2.5 h-56 overflow-y-auto custom-scrollbar">
        {visibleEmojis.length === 0 ? (
          <div
            className={`h-full flex flex-col items-center justify-center text-center px-4 text-xs ${
              darkMode ? 'text-[#8696a0]' : 'text-[#54656f]'
            }`}
          >
            {searchQuery.trim()
              ? 'Nenhum emoji encontrado para essa busca.'
              : 'Você ainda não usou emojis recentemente.'}
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-0.5">
            {visibleEmojis.map((emoji) => (
              <button
                key={`${activeCategoryId}-${emoji.char}`}
                type="button"
                title={emoji.name}
                aria-label={emoji.name}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handlePick(emoji.char)}
                className={`h-9 w-full flex items-center justify-center rounded-lg text-[21px] leading-none transition-transform active:scale-95 hover:scale-110 cursor-pointer ${
                  darkMode ? 'hover:bg-[#2a3942]' : 'hover:bg-[#f0f2f5]'
                }`}
              >
                {emoji.char}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
