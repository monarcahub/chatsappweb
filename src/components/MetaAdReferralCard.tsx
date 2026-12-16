import React, { useEffect, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Megaphone, Video } from 'lucide-react';
import { SanitizedMetaAdReferral } from '../types';

interface MetaAdReferralCardProps {
  referral: SanitizedMetaAdReferral;
  darkMode: boolean;
}

export const MetaAdReferralCard: React.FC<MetaAdReferralCardProps> = ({
  referral,
  darkMode,
}) => {
  const [thumbError, setThumbError] = useState(false);

  useEffect(() => {
    setThumbError(false);
  }, [referral.thumbnailUrl]);

  const showThumbnailImg = Boolean(referral.thumbnailUrl && !thumbError);
  const isVideo = referral.mediaType === 'video';
  const hasTextDetails = Boolean(referral.headline || referral.body);

  return (
    <div
      data-testid="meta-ad-referral-card"
      onClick={(e) => e.stopPropagation()}
      className={`mb-2 rounded-lg border overflow-hidden transition-colors ${
        darkMode
          ? 'bg-[#182229] border-[#2a3942] text-[#e9edef]'
          : 'bg-[#f0f2f5] border-[#d1d7db] text-[#111b21]'
      }`}
    >
      {/* Cabeçalho compacto de identificação */}
      <div
        className={`px-2.5 py-1.5 pr-6 flex items-center justify-between gap-2 border-b text-[11px] ${
          darkMode
            ? 'bg-[#111b21]/60 border-[#2a3942]/80 text-[#aebac1]'
            : 'bg-white/70 border-[#e9edef] text-[#54656f]'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Megaphone className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
          <span className="font-semibold truncate text-[#00a884]">Anúncio da Meta</span>
        </div>

        {referral.mediaTypeLabel && (
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
              darkMode
                ? 'bg-[#202c33] text-[#d1d7db] border border-[#313d45]'
                : 'bg-white text-[#54656f] border border-[#d1d7db]'
            }`}
          >
            {isVideo ? (
              <Video className="w-2.5 h-2.5 text-[#00a884]" />
            ) : (
              <ImageIcon className="w-2.5 h-2.5 text-[#00a884]" />
            )}
            <span>{referral.mediaTypeLabel}</span>
          </span>
        )}
      </div>

      {/* Corpo com miniatura (ou ícone representativo) + título e descrição */}
      <div className="p-2.5 flex items-start gap-2.5">
        <div
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-md overflow-hidden shrink-0 flex items-center justify-center border ${
            darkMode
              ? 'bg-[#111b21] border-[#2a3942] text-[#8696a0]'
              : 'bg-white border-[#d1d7db] text-[#667781]'
          }`}
        >
          {showThumbnailImg ? (
            <img
              src={referral.thumbnailUrl}
              alt={referral.headline || 'Miniatura do anúncio da Meta'}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setThumbError(true)}
              className="w-full h-full object-cover"
            />
          ) : isVideo ? (
            <Video className="w-6 h-6 text-[#00a884]" aria-label="Formato de vídeo" />
          ) : (
            <ImageIcon className="w-6 h-6 text-[#00a884]" aria-label="Formato de imagem" />
          )}
        </div>

        <div className="min-w-0 flex-1 flex flex-col justify-center">
          {referral.headline && (
            <p
              className={`text-xs font-semibold leading-snug line-clamp-2 break-words ${
                darkMode ? 'text-[#e9edef]' : 'text-[#111b21]'
              }`}
            >
              {referral.headline}
            </p>
          )}

          {referral.body && (
            <p
              className={`text-[11px] leading-snug line-clamp-2 break-words ${
                referral.headline ? 'mt-0.5' : ''
              } ${darkMode ? 'text-[#aebac1]' : 'text-[#54656f]'}`}
            >
              {referral.body}
            </p>
          )}

          {!hasTextDetails && (
            <p className={`text-[11px] italic ${darkMode ? 'text-[#8696a0]' : 'text-[#667781]'}`}>
              Mensagem originada por anúncio da Meta
            </p>
          )}

          {referral.sourceUrl && (
            <a
              href={referral.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={`inline-flex items-center gap-1 text-[11px] font-medium mt-1.5 hover:underline underline-offset-2 w-fit ${
                darkMode ? 'text-[#53bdeb]' : 'text-[#027eb5]'
              }`}
            >
              <span>Visualizar anúncio</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
