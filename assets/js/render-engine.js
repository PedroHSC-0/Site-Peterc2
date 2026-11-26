/**
 * MOTOR DE RENDERIZAÇÃO AUTOMÁTICA DO SITE (RENDER ENGINE)
 * 
 * Lê centralizadamente os dados de SITE_DATA e garante a renderização
 * 100% dinâmica de todas as páginas do site:
 * 1. Seção de Vídeos em Destaque (no topo da home).
 * 2. Lançamentos Recentes & Colaborações.
 * 3. Páginas dos Artistas (integrantes, fotos, lançamentos e contatos).
 * 4. Páginas dos Álbuns e Singulados (capa, créditos, streaming e tracklist).
 * 5. Player de Música (reprodutor de vídeo/foto, letras, créditos e navegação).
 * 6. Gerenciamento e aplicação de plano de fundo dinâmico e responsivo.
 */

(function () {

  const BLANK_IMG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";

  function escapeHtml(value) {
    if (value == null) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url, allowHash = false) {
    if (url == null) return '';
    const raw = String(url).trim();
    if (!raw) return '';
    if (allowHash && raw.startsWith('#')) return raw;
    const compact = raw.replace(/[\u0000-\u0020]+/g, '');
    if (compact.startsWith('//')) return '';
    const schemeMatch = compact.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      return (scheme === 'http' || scheme === 'https' || scheme === 'mailto') ? raw : '';
    }
    return raw;
  }

  function extractYoutubeId(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    const match = str.match(/(?:youtu\.be\/|v\/|e\/|u\/\w+\/|embed\/|shorts\/|[?&]v=|^v=)([^#&?]+)/);
    const candidate = match ? match[1] : str;
    return /^[A-Za-z0-9_-]{6,20}$/.test(candidate) ? candidate : '';
  }

  function updateFavicon(href) {
    if (typeof document === 'undefined' || !href) return;
    const safeHref = sanitizeUrl(href);
    if (!safeHref) return;
    const favicon = document.querySelector('link[rel="icon"]');
    if (!favicon) return;
    const cleanPath = safeHref.split(/[?#]/)[0].toLowerCase();
    let mimeType = 'image/webp';
    if (cleanPath.endsWith('.png')) mimeType = 'image/png';
    else if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (cleanPath.endsWith('.svg')) mimeType = 'image/svg+xml';
    favicon.type = mimeType;
    favicon.href = safeHref;
  }

  function handleImageLoad(img) {
    if (!img) return;
    const src = img.getAttribute('src') || '';
    if (src && src !== BLANK_IMG && img.naturalWidth > 0) {
      img.classList.add('is-loaded');
    }
  }

  function handleImageError(img) {
    if (!img || img.dataset.fallbackApplied === '1') return;
    img.dataset.fallbackApplied = '1';
    img.classList.remove('is-loaded');
    img.src = BLANK_IMG;
  }

  function setImageWithPlaceholder(imgEl, src, alt = '') {
    if (!imgEl) return;
    imgEl.classList.add('img-placeholder');
    imgEl.classList.remove('is-loaded');
    delete imgEl.dataset.fallbackApplied;
    delete imgEl.dataset.placeholderBound;
    imgEl.alt = alt;
    imgEl.onload = () => handleImageLoad(imgEl);
    imgEl.onerror = () => handleImageError(imgEl);
    imgEl.src = BLANK_IMG;
    const safeSrc = sanitizeUrl(src);
    if (!safeSrc) return;
    imgEl.src = safeSrc;
    if (imgEl.complete && imgEl.naturalWidth > 0) {
      imgEl.classList.add('is-loaded');
    }
  }

  // =========================================================
  // AUXILIARES DE CAMINHO, DATA E SELEÇÃO DE ENTIDADES
  // =========================================================

  /**
   * Ordena coleções de objetos por releaseDate.
   */
  function sortItemsByDate(items, order = 'desc', fallback = '9999-12-31') {
    if (!Array.isArray(items)) return [];
    return [...items].sort((a, b) => {
      const dateA = new Date(a.releaseDate || fallback);
      const dateB = new Date(b.releaseDate || fallback);
      return order === 'asc' ? dateA - dateB : dateB - dateA;
    });
  }

  /**
   * Formata datas ISO (YYYY-MM-DD) para exibição brasileira (DD/MM/YYYY).
   */
  function formatDateBR(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dateStr;
  }

  /**
   * Determina o prefixo relativo (ex: '../../') baseado na profundidade da URL atual.
   */
  function getDepthPrefix() {
    const path = (typeof location !== 'undefined' && location.pathname) ? location.pathname.replace(/\\/g, '/') : '';
    if (/\/projetos\/[^/]+\/musicas(\/|$)/i.test(path)) return '../../../';
    if (path.includes('/projetos/musicas/') || path.endsWith('/projetos/musicas')) return '../../';
    if (path.includes('/musicas/') || path.endsWith('/musicas')) return '../../../';
    if (/\/projetos\/(index\.html)?$/i.test(path) || path.endsWith('/projetos') || path.endsWith('/projetos/')) return '../';
    if (/\/artistas\/(index\.html)?$/i.test(path) || path.endsWith('/artistas') || path.endsWith('/artistas/')) return '../';
    if (path.includes('/artistas/') || path.includes('/projetos/')) return '../../';
    if (path.includes('/sobre/') || path.endsWith('/sobre')) return '../';
    return '';
  }

  /**
   * Ajusta URLs relativas internas de acordo com a profundidade da página atual.
   */
  function resolveRelativePath(url) {
    if (!url || url.startsWith('http') || url.startsWith('/') || url.startsWith('.')) {
      return url || '';
    }
    return getDepthPrefix() + url;
  }

  /**
   * Identifica a página atual via data-page do body ou fallback pelo pathname.
   */
  function getCurrentPage() {
    const bodyPage = typeof document !== 'undefined' && document.body
      ? document.body.dataset.page
      : '';
    if (bodyPage) return bodyPage;

    const path = (typeof location !== 'undefined' && location.pathname)
      ? location.pathname.toLowerCase().replace(/\\/g, '/')
      : '';
    if (path.includes('/musicas/') || path.endsWith('/musicas')) return 'song';
    if (path.includes('/projetos/')) return 'album';
    if (path.includes('/artistas/')) return 'artist';
    if (path.includes('/sobre/') || path.endsWith('/sobre')) return 'about';
    return 'home';
  }

  /**
   * Auxiliar para definir ou atualizar uma metatag no <head>.
   */
  function setMetaTag(attrName, attrVal, content) {
    if (!content || typeof document === 'undefined') return;
    let tag = document.querySelector(`meta[${attrName}="${attrVal}"]`);
    if (!tag) {
      tag = document.createElement('meta');
      tag.setAttribute(attrName, attrVal);
      document.head.appendChild(tag);
    }
    tag.setAttribute('content', content);
  }

  /**
   * Atualiza dinamicamente as metatags de SEO, Open Graph e Twitter Cards da página.
   */
  function updatePageMeta({ title, description, image, type = 'website' } = {}) {
    if (typeof document === 'undefined') return;

    if (title) {
      document.title = title;
      setMetaTag('property', 'og:title', title);
      setMetaTag('name', 'twitter:title', title);
    }
    if (description) {
      setMetaTag('name', 'description', description);
      setMetaTag('property', 'og:description', description);
      setMetaTag('name', 'twitter:description', description);
    }
    if (image) {
      let fullImageUrl = image;
      try {
        if (typeof location !== 'undefined' && !image.startsWith('http://') && !image.startsWith('https://')) {
          fullImageUrl = new URL(image, location.href).href;
        }
      } catch (e) {}
      setMetaTag('property', 'og:image', fullImageUrl);
      setMetaTag('name', 'twitter:image', fullImageUrl);
    }
    if (type) {
      setMetaTag('property', 'og:type', type);
    }
    if (typeof location !== 'undefined') {
      setMetaTag('property', 'og:url', location.href);
    }
  }

  /**
   * Identifica a chave do artista atual a partir da classe do body ou pathname.
   */
  function getCurrentArtistKey() {
    if (typeof SITE_DATA === 'undefined' || !SITE_DATA.artists) return null;
    const b = typeof document !== 'undefined' ? document.body : null;
    const path = (typeof location !== 'undefined' && location.pathname) ? location.pathname.toLowerCase().replace(/\\/g, '/') : '';

    if (typeof location !== 'undefined' && location.search) {
      const params = new URLSearchParams(location.search);
      if (params.has('artist') || params.has('artista') || params.has('id')) {
        const artistParam = (params.get('artist') || params.get('artista') || params.get('id') || '').trim().toLowerCase();
        if (!artistParam) return null;
        for (const key of Object.keys(SITE_DATA.artists)) {
          if (key.toLowerCase() === artistParam) return key;
        }
        return null;
      }
    }

    for (const key of Object.keys(SITE_DATA.artists)) {
      if ((b && b.classList.contains(`artist-${key}`)) || path.includes(`/artistas/${key}`) || path.includes(`/${key}/`) || path.endsWith(`/${key}`)) {
        return key;
      }
    }

    if (/\/artistas\/(index\.html)?$/i.test(path) || path.endsWith('/artistas') || path.endsWith('/artistas/')) {
      return Object.keys(SITE_DATA.artists)[0] || null;
    }

    return null;
  }

  /**
   * Identifica o objeto do álbum/single atual a partir da classe do body ou pathname.
   */
  function getCurrentAlbum() {
    if (typeof SITE_DATA === 'undefined' || !SITE_DATA.albums) return null;
    const b = typeof document !== 'undefined' ? document.body : null;
    const path = (typeof location !== 'undefined' && location.pathname) ? location.pathname.toLowerCase().replace(/\\/g, '/') : '';

    if (typeof location !== 'undefined' && location.search) {
      const params = new URLSearchParams(location.search);
      if (params.has('album') || params.has('id') || params.has('projeto')) {
        const albumParam = (params.get('album') || params.get('id') || params.get('projeto') || '').trim().toLowerCase();
        if (!albumParam) return null;
        return SITE_DATA.albums.find(a => a.id && a.id.toLowerCase() === albumParam) || null;
      }
    }

    return SITE_DATA.albums.find(album => {
      if (path.includes(album.id) || (b && b.classList.contains(album.id))) return true;
      if (album.link) {
        const folder = album.link.split('/')[1];
        if (folder && path.includes(folder)) return true;
      }
      if (b && album.id === 'the-ocean-trench' && b.classList.contains('ocean-trench')) return true;
      return false;
    }) || null;
  }

  // =========================================================
  // CONSULTAS DE DADOS
  // =========================================================

  function getSortedVideos(order = 'desc') {
    return sortItemsByDate(SITE_DATA?.videos, order, '1970-01-01');
  }

  function getSortedAlbums(order = 'desc') {
    return sortItemsByDate(SITE_DATA?.albums, order, '9999-12-31');
  }

  function getRecentReleases(limit = 4) {
    if (typeof SITE_DATA === 'undefined' || !SITE_DATA.albums) return [];
    const maxItems = typeof limit === 'number' && limit > 0 ? limit : 4;
    return getSortedAlbums('desc').slice(0, maxItems);
  }

  const DEFAULT_CONTACT_INFO = {
    instagram: { label: "Instagram", icon: "assets/imagens/icones/instagram.svg" },
    youtube:   { label: "YouTube",   icon: "assets/imagens/icones/youtube.svg" },
    spotify:   { label: "Spotify",   icon: "assets/imagens/icones/spotify.svg" },
    apple:     { label: "Apple Music", icon: "assets/imagens/icones/apple.svg" },
    bandcamp:  { label: "Bandcamp",  icon: "assets/imagens/icones/bandcamp.svg" }
  };

  function getDefaultContactInfo(key) {
    if (DEFAULT_CONTACT_INFO[key]) return DEFAULT_CONTACT_INFO[key];
    if (/^bandcamp\d*$/i.test(key)) return DEFAULT_CONTACT_INFO.bandcamp;
    return {};
  }

  /**
   * Retorna a URL da página do artista (calculada dinamicamente a partir do id caso omitida).
   */
  function getArtistPage(artist) {
    if (!artist) return 'artistas/index.html';
    if (typeof artist === 'string') return `artistas/index.html?id=${encodeURIComponent(artist)}`;
    if (artist.page) return artist.page;
    const id = artist.id || '';
    return `artistas/index.html?id=${encodeURIComponent(id)}`;
  }

  /**
   * Retorna a URL da página do lançamento (calculada dinamicamente a partir do id caso omitida).
   */
  function getAlbumLink(album) {
    if (!album) return 'projetos/index.html';
    if (typeof album === 'string') return `projetos/index.html?id=${encodeURIComponent(album)}`;
    if (album.link) return album.link;
    return `projetos/index.html?id=${encodeURIComponent(album.id || '')}`;
  }

  /**
   * Renderiza os itens individuais de contato de um artista.
   */
  function renderContactItems(contacts, prefix = '') {
    if (!contacts) return '';
    return Object.entries(contacts).map(([key, item]) => {
      if (!item) return '';
      const fallback = getDefaultContactInfo(key);
      const iconPath = escapeHtml(sanitizeUrl(prefix + (item.icon || fallback.icon || '')));
      const rawLabel = item.label || fallback.label || key;
      const label = escapeHtml(rawLabel);
      const value = escapeHtml(item.value || (item.url ? rawLabel : 'Em Breve'));
      const safeUrl = sanitizeUrl(item.url);
      if (safeUrl) {
        return `
          <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="contact-item clickable">
            <img src="${iconPath}" alt="${label}" class="icon">
            <span class="label">${label}</span>
            <span class="value">${value}</span>
          </a>
        `;
      } else {
        return `
          <div class="contact-item placeholder">
            <img src="${iconPath}" alt="${label}" class="icon">
            <span class="label">${label}</span>
            <span class="value">${escapeHtml(item.value || 'Em Breve')}</span>
          </div>
        `;
      }
    }).join('');
  }

  // =========================================================
  // 0. RENDERIZADOR PADRONIZADO DA BARRA DE NAVEGAÇÃO (TOP-NAV)
  // =========================================================

  function renderTopNav() {
    const navContainer = document.querySelector('.top-nav-container');
    if (!navContainer) return;

    const prefix = getDepthPrefix();
    const page = getCurrentPage();
    const hasLocalContact = !!document.getElementById('contato');

    const isHome = page === 'home';
    const isSobre = page === 'about';

    const homeUrl = escapeHtml(prefix ? prefix + 'index.html' : 'index.html');
    const sobreUrl = escapeHtml(prefix + 'sobre/index.html');
    const merchUrl = escapeHtml(isHome ? '#merch' : (prefix + 'index.html#merch'));
    const contatoUrl = escapeHtml(hasLocalContact ? '#contato' : (prefix + 'index.html#contato'));

    let artistsLinksHTML = '';
    const currentArtistKey = page === 'artist' ? getCurrentArtistKey() : null;
    if (typeof SITE_DATA !== 'undefined' && SITE_DATA.artists) {
      artistsLinksHTML = Object.values(SITE_DATA.artists).map(artist => {
        const artistUrl = escapeHtml(sanitizeUrl(prefix + getArtistPage(artist)));
        const isActive = page === 'artist' && currentArtistKey === artist.id;
        return `<a href="${artistUrl}" class="${isActive ? 'active' : ''}"${isActive ? ' aria-current="page"' : ''}>${escapeHtml((artist.name || '').toUpperCase())}</a>`;
      }).join('\n        ');
    }

    navContainer.innerHTML = `
      <a href="${homeUrl}" class="top-nav-logo">PIGPENFAN</a>
      <nav class="top-nav-links" aria-label="Navegação principal">
        <a href="${homeUrl}" class="${isHome ? 'active' : ''}"${isHome ? ' aria-current="page"' : ''}>INÍCIO</a>
        ${artistsLinksHTML}
        <a href="${merchUrl}">MERCH</a>
        <a href="${sobreUrl}" class="${isSobre ? 'active' : ''}"${isSobre ? ' aria-current="page"' : ''}>SOBRE</a>
        <a href="${contatoUrl}" class="nav-contact-btn">CONTATO</a>
      </nav>
    `;
  }

  // =========================================================
  // 1. RENDERIZADOR DA SEÇÃO DE VÍDEOS EM DESTAQUE (CAROUSEL)
  // =========================================================

  function renderFeaturedVideosSection() {
    const section = document.getElementById('featured-videos-section');
    if (!section || typeof SITE_DATA === 'undefined' || !SITE_DATA.videos || SITE_DATA.videos.length === 0) return;

    const videos = getSortedVideos('desc');
    let currentIdx = 0;

    function getEmbedUrl(rawYoutube) {
      const ytId = extractYoutubeId(rawYoutube);
      return ytId ? `https://www.youtube.com/embed/${encodeURIComponent(ytId)}` : '';
    }

    function scrollActiveThumbIntoView() {
      const thumbsContainer = document.getElementById('video-carousel-thumbs');
      if (!thumbsContainer) return;
      const activeCard = thumbsContainer.children[currentIdx];
      if (!activeCard) return;

      const containerWidth = thumbsContainer.clientWidth;
      const cardLeft = activeCard.offsetLeft;
      const cardWidth = activeCard.offsetWidth;
      const currentScroll = thumbsContainer.scrollLeft;

      if (cardLeft < currentScroll) {
        thumbsContainer.scrollTo({ left: cardLeft, behavior: 'smooth' });
      } else if (cardLeft + cardWidth > currentScroll + containerWidth) {
        thumbsContainer.scrollTo({ left: cardLeft + cardWidth - containerWidth, behavior: 'smooth' });
      }
    }

    function updateStage() {
      const video = videos[currentIdx];
      const videoEmbedUrl = getEmbedUrl(video.youtube);

      const iframe = document.getElementById('featured-video-iframe');
      if (iframe) {
        if (videoEmbedUrl && iframe.src !== videoEmbedUrl) {
          iframe.src = videoEmbedUrl;
        } else if (!videoEmbedUrl) {
          iframe.removeAttribute('src');
        }
        iframe.title = video.title || '';
      }

      const counter = section.querySelector('.video-carousel-counter');
      if (counter) counter.textContent = `${currentIdx + 1} / ${videos.length}`;

      const titleEl = section.querySelector('.video-carousel-info-title');
      if (titleEl) titleEl.textContent = video.title || '';

      const metaEl = section.querySelector('.video-carousel-info-meta');
      if (metaEl) metaEl.textContent = `${video.artist || ''} ${video.releaseDate ? '• Lançamento: ' + formatDateBR(video.releaseDate) : ''}`.trim();

      const descEl = section.querySelector('.video-carousel-info-desc');
      if (descEl) {
        descEl.textContent = video.description || '';
        descEl.style.display = video.description ? 'block' : 'none';
      }

      const thumbCards = section.querySelectorAll('.video-carousel-thumb-card');
      thumbCards.forEach((card, idx) => {
        if (idx === currentIdx) {
          card.classList.add('active');
          card.setAttribute('aria-current', 'true');
        } else {
          card.classList.remove('active');
          card.removeAttribute('aria-current');
        }
      });

      scrollActiveThumbIntoView();
    }

    function buildCarousel() {
      const video = videos[currentIdx];
      const videoEmbedUrl = getEmbedUrl(video.youtube);

      const thumbsHTML = videos.map((v, i) => {
        const thumbSrc = v.cover ? escapeHtml(sanitizeUrl(resolveRelativePath(v.cover))) : BLANK_IMG;
        const vTitle = escapeHtml(v.title || '');
        const vArtist = escapeHtml(v.artist || '');
        return `
          <button 
            type="button"
            class="video-carousel-thumb-card ${i === currentIdx ? 'active' : ''}" 
            data-video-index="${i}"
            title="${vTitle}"
            ${i === currentIdx ? 'aria-current="true"' : ''}
          >
            <img 
              src="${thumbSrc}" 
              alt="${vTitle}" 
              class="video-carousel-thumb-cover img-placeholder"
              loading="${i < 4 ? 'eager' : 'lazy'}"
              decoding="async"
            >
            <span class="video-carousel-thumb-title">${vTitle}</span>
            <span class="video-carousel-thumb-artist">${vArtist}</span>
          </button>
        `;
      }).join('');

      const safeTitle = escapeHtml(video.title || '');
      const safeMeta = escapeHtml(`${video.artist || ''} ${video.releaseDate ? '• Lançamento: ' + formatDateBR(video.releaseDate) : ''}`.trim());
      const safeDesc = escapeHtml(video.description || '');

      section.innerHTML = `
        <div class="video-carousel-container">
          <div class="video-carousel-header">
            <h2 class="video-carousel-title">Vídeos em Destaque</h2>
            <div class="video-carousel-controls">
              <span class="video-carousel-counter">${currentIdx + 1} / ${videos.length}</span>
              <button type="button" class="video-carousel-btn" data-video-action="prev" title="Anterior" aria-label="Vídeo anterior">‹</button>
              <button type="button" class="video-carousel-btn" data-video-action="next" title="Próximo" aria-label="Próximo vídeo">›</button>
            </div>
          </div>
          
          <div class="video-carousel-stage">
            <div class="video-carousel-player-wrapper">
              <iframe
                id="featured-video-iframe"
                ${videoEmbedUrl ? `src="${escapeHtml(videoEmbedUrl)}"` : ''}
                title="${safeTitle}"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerpolicy="strict-origin-when-cross-origin"
                allowfullscreen>
              </iframe>
            </div>

            <div class="video-carousel-info">
              <div class="video-carousel-info-title">${safeTitle}</div>
              <div class="video-carousel-info-meta">${safeMeta}</div>
              <div class="video-carousel-info-desc"${video.description ? '' : ' style="display: none;"'}>${safeDesc}</div>
            </div>

            <div class="video-carousel-thumbs-header">
              <span class="video-carousel-thumbs-label">TODOS OS VÍDEOS (${videos.length})</span>
              <div class="video-carousel-thumbs-nav" ${videos.length <= 4 ? 'style="display:none;"' : ''}>
                <button type="button" class="video-carousel-thumbs-btn" data-video-action="thumbs-prev" title="Rolar anteriores" aria-label="Rolar miniaturas anteriores">‹</button>
                <button type="button" class="video-carousel-thumbs-btn" data-video-action="thumbs-next" title="Rolar próximos" aria-label="Rolar próximas miniaturas">›</button>
              </div>
            </div>

            <div class="video-carousel-thumbs" id="video-carousel-thumbs" tabindex="0" aria-label="Carrossel de vídeos">
              ${thumbsHTML}
            </div>
          </div>
        </div>
      `;
      section.style.display = 'block';
      initImagePlaceholders(section);
      scrollActiveThumbIntoView();
    }

    if (!section.dataset.carouselBound) {
      section.dataset.carouselBound = '1';
      section.addEventListener('click', (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        const actionBtn = target.closest('[data-video-action]');
        if (actionBtn) {
          const action = actionBtn.dataset.videoAction;
          if (action === 'prev') window.SiteEngine.prevFeaturedVideo();
          else if (action === 'next') window.SiteEngine.nextFeaturedVideo();
          else if (action === 'thumbs-prev') window.SiteEngine.scrollVideoThumbs(-1);
          else if (action === 'thumbs-next') window.SiteEngine.scrollVideoThumbs(1);
          return;
        }
        const thumbCard = target.closest('[data-video-index]');
        if (thumbCard) {
          const idx = Number(thumbCard.dataset.videoIndex);
          if (!Number.isNaN(idx)) window.SiteEngine.switchFeaturedVideo(idx);
        }
      });
    }

    window.SiteEngine = window.SiteEngine || {};
    window.SiteEngine.switchFeaturedVideo = function(index) {
      if (index >= 0 && index < videos.length) {
        currentIdx = index;
        updateStage();
      }
    };

    window.SiteEngine.prevFeaturedVideo = function() {
      currentIdx = (currentIdx - 1 + videos.length) % videos.length;
      updateStage();
    };

    window.SiteEngine.nextFeaturedVideo = function() {
      currentIdx = (currentIdx + 1) % videos.length;
      updateStage();
    };

    window.SiteEngine.scrollVideoThumbs = function(direction) {
      const thumbsContainer = document.getElementById('video-carousel-thumbs');
      if (thumbsContainer) {
        const card = thumbsContainer.querySelector('.video-carousel-thumb-card');
        const step = card ? (card.offsetWidth + 10) : 220;
        thumbsContainer.scrollBy({ left: direction * step, behavior: 'smooth' });
      }
    };

    buildCarousel();
  }

  // =========================================================
  // 2. RENDERIZADOR DE LANÇAMENTOS RECENTES (HOME)
  // =========================================================

  function renderRecentReleasesSection() {
    const section = document.getElementById('recent-releases-section');
    const gallery = document.getElementById('recent-releases-gallery');
    if (!section || !gallery) return;

    const recentAlbums = getRecentReleases(4);
    if (recentAlbums.length === 0) {
      section.style.display = 'none';
      return;
    }

    gallery.innerHTML = recentAlbums.map((album, idx) => {
      const coverImg = album.cover ? escapeHtml(sanitizeUrl(resolveRelativePath(album.cover))) : BLANK_IMG;
      const link = escapeHtml(sanitizeUrl(resolveRelativePath(getAlbumLink(album))));
      const priority = idx < 4 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
      const title = escapeHtml(album.title || '');
      const subtitle = escapeHtml(album.subtitle || '');
      return `
        <a href="${link}" class="album-card" data-release-date="${escapeHtml(album.releaseDate || '')}">
          <img 
            src="${coverImg}" 
            alt="${title}" 
            class="album-card-cover img-placeholder"
            ${priority}
            decoding="async"
          >
          <span class="album-card-title">${title}</span>
          <span class="album-card-sub">${subtitle}</span>
        </a>
      `;
    }).join('');

    initImagePlaceholders(gallery);
    section.style.display = 'block';
  }

  // =========================================================
  // 3. RENDERIZADORES DA PÁGINA INICIAL (HOME)
  // =========================================================

  function renderHomeArtists() {
    const gallery = document.getElementById('home-artists-gallery') || document.querySelector('.center > .artist-gallery');
    if (!gallery || typeof SITE_DATA === 'undefined' || !SITE_DATA.artists) return;
    const prefix = getDepthPrefix();
    gallery.innerHTML = Object.values(SITE_DATA.artists).map(artist => {
      const name = escapeHtml(artist.name || '');
      const href = escapeHtml(sanitizeUrl(prefix + getArtistPage(artist)));
      const portrait = escapeHtml(sanitizeUrl(prefix + (artist.portrait || `assets/imagens/icones/${artist.id}-icon.webp`)));
      return `
        <a href="${href}" class="artist-image-card">
          <img 
            src="${portrait}" 
            alt="${name}" 
            class="artist-portrait img-placeholder"
            loading="eager"
            decoding="async"
          >
          <span class="artist-card-title">${name}</span>
        </a>
      `;
    }).join('');
    initImagePlaceholders(gallery);
  }

  function renderHomeCollaborations() {
    const gallery = document.getElementById('collab-albums-gallery') || document.querySelector('.collab-section:not(#recent-releases-section):not(#featured-videos-section):not(#merch) .album-gallery');
    if (!gallery || typeof SITE_DATA === 'undefined' || !SITE_DATA.albums) return;
    const collabs = sortItemsByDate(
      SITE_DATA.albums.filter(album => album.type === 'Colaboração' || (album.artists && album.artists.length > 1)),
      'asc'
    );
    const prefix = getDepthPrefix();
    gallery.innerHTML = collabs.map(album => {
      const href = escapeHtml(sanitizeUrl(prefix + getAlbumLink(album)));
      const cover = album.cover ? escapeHtml(sanitizeUrl(prefix + album.cover)) : BLANK_IMG;
      const title = escapeHtml(album.title || '');
      const subtitle = escapeHtml(album.subtitle || '');
      return `
        <a href="${href}" class="album-card" data-release-date="${escapeHtml(album.releaseDate || '')}">
          <img 
            src="${cover}" 
            alt="${title}" 
            class="album-card-cover img-placeholder"
            loading="lazy"
            decoding="async"
          >
          <span class="album-card-title">${title}</span>
          <span class="album-card-sub">${subtitle}</span>
        </a>
      `;
    }).join('');
    initImagePlaceholders(gallery);
  }

  function renderHomeContacts() {
    const container = document.getElementById('home-contacts-container');
    if (!container || typeof SITE_DATA === 'undefined' || !SITE_DATA.artists) return;
    const prefix = getDepthPrefix();
    container.innerHTML = Object.values(SITE_DATA.artists).map(artist => `
      <div class="contact-group">
        <h3 class="contact-group-title">${escapeHtml(artist.name || '')}</h3>
        <div class="contact-list">
          ${renderContactItems(artist.contacts, prefix)}
        </div>
      </div>
    `).join('');
  }

  // =========================================================
  // 4. RENDERIZADOR DE ARTISTAS (PÁGINAS DE ARTISTAS)
  // =========================================================

  function renderArtistPage() {
    const prefix = getDepthPrefix();
    const artistKey = getCurrentArtistKey();
    const artist = (artistKey && typeof SITE_DATA !== 'undefined' && SITE_DATA.artists)
      ? SITE_DATA.artists[artistKey]
      : null;

    if (typeof document !== 'undefined' && document.body) {
      for (const cls of Array.from(document.body.classList)) {
        if (cls.startsWith('artist-')) {
          document.body.classList.remove(cls);
        }
      }
    }

    const portraitImg = document.getElementById('artist-portrait-img') || document.querySelector('.center .artist-portrait');
    const titleEl = document.getElementById('artist-name-title') || document.querySelector('.center > h1');
    const membersBox = document.getElementById('artist-members-box') || document.querySelector('.members-box');
    const gallery = document.getElementById('artist-albums-gallery') || document.querySelector('.artist-projects .album-gallery');
    const contactHeader = document.getElementById('artist-contact-header') || document.querySelector('#contato .contacts-header');
    const contactList = document.getElementById('artist-contact-list') || document.querySelector('#contato .contact-list');
    const contactSection = document.getElementById('contato');

    if (!artist) {
      updatePageMeta({
        title: 'Artista não encontrado | Pigpenfan',
        description: 'Artista não encontrado no catálogo oficial Pigpenfan.'
      });
      if (portraitImg) {
        const wrapper = portraitImg.parentElement;
        if (wrapper && wrapper.tagName !== 'MAIN' && wrapper.tagName !== 'BODY') {
          wrapper.style.display = 'none';
        } else {
          portraitImg.style.display = 'none';
        }
      }
      if (titleEl) titleEl.textContent = 'ARTISTA NÃO ENCONTRADO';
      if (membersBox) membersBox.style.display = 'none';
      if (gallery) {
        gallery.innerHTML = `<div class="not-found-box"><p class="not-found-msg">Artista não encontrado.</p><a href="${escapeHtml(prefix + 'index.html')}" class="back">← voltar ao início</a></div>`;
      }
      if (contactSection) contactSection.style.display = 'none';
      return;
    }

    if (portraitImg) {
      const wrapper = portraitImg.parentElement;
      if (wrapper) wrapper.style.display = '';
      portraitImg.style.display = '';
    }
    if (contactSection) contactSection.style.display = '';

    // 1. Título e Metatags da página (SEO & Social Sharing)
    const metaTitle = `${artist.name} | Pigpenfan`;
    const metaDesc = artist.role 
      ? `${artist.name} (${artist.role}) no coletivo musical Pigpenfan. Discografia, lançamentos e contatos.`
      : `Perfil e lançamentos de ${artist.name} no coletivo musical Pigpenfan.`;
    const metaImg = artist.portrait ? prefix + artist.portrait : '';
    updatePageMeta({ title: metaTitle, description: metaDesc, image: metaImg, type: 'profile' });

    // 2. Classe do body para estilos CSS do artista
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.add(`artist-${artistKey}`);
    }

    // 3. Favicon da aba
    if (artist.portrait) {
      updateFavicon(prefix + artist.portrait);
    }

    // 4. Imagem do artista
    if (portraitImg) {
      setImageWithPlaceholder(portraitImg, artist.portrait ? prefix + artist.portrait : '', artist.name || '');
    }

    // 5. Nome do artista no topo
    if (titleEl) {
      titleEl.textContent = (artist.name || '').toUpperCase();
    }

    // 6. Integrantes da banda (se houver)
    if (membersBox) {
      if (artist.members && artist.members.length > 0) {
        membersBox.innerHTML = `
          <h2>INTEGRANTES</h2>
          <ul style="list-style: none; padding: 0; margin: 0; font-size: 13px; color: #cccccc; line-height: 1.8;">
            ${artist.members.map(m => `<li><strong style="color: #ffffff;">${escapeHtml(m.name || '')}</strong> — ${escapeHtml(m.role || '')}</li>`).join('')}
          </ul>
        `;
        membersBox.style.display = 'block';
      } else {
        membersBox.style.display = 'none';
      }
    }

    // 7. Lançamentos do artista
    if (gallery && SITE_DATA.albums) {
      const artistAlbums = sortItemsByDate(
        SITE_DATA.albums.filter(album => album.artists && album.artists.includes(artistKey)),
        'desc'
      );
      if (artistAlbums.length === 0) {
        gallery.innerHTML = '<p class="merch-notice" style="display:block; width:100%; text-align:center;">Em Breve</p>';
      } else {
        gallery.innerHTML = artistAlbums.map((album, idx) => {
          const href = escapeHtml(sanitizeUrl(prefix + getAlbumLink(album)));
          const cover = album.cover ? escapeHtml(sanitizeUrl(prefix + album.cover)) : BLANK_IMG;
          const title = escapeHtml(album.title || '');
          const subtitle = escapeHtml(album.subtitle || '');
          return `
            <a href="${href}" class="album-card" data-release-date="${escapeHtml(album.releaseDate || '')}">
              <img 
                src="${cover}" 
                alt="${title}" 
                class="album-card-cover img-placeholder"
                loading="${idx < 4 ? 'eager' : 'lazy'}"
                decoding="async"
              >
              <span class="album-card-title">${title}</span>
              <span class="album-card-sub">${subtitle}</span>
            </a>
          `;
        }).join('');
        initImagePlaceholders(gallery);
      }
    }

    // 8. Seção de contato do artista
    if (contactHeader) {
      contactHeader.textContent = `CONTATO - ${(artist.name || '').toUpperCase()}`;
    }

    if (contactList && artist.contacts) {
      contactList.innerHTML = renderContactItems(artist.contacts, prefix);
    }
  }

  // =========================================================
  // 5. RENDERIZADOR DE ÁLBUNS E SINGLES (PÁGINAS DE PROJETOS)
  // =========================================================

  function renderAlbumPage() {
    if (getCurrentPage() !== 'album') return;

    const prefix = getDepthPrefix();
    const album = getCurrentAlbum();

    if (typeof document !== 'undefined' && document.body) {
      for (const cls of Array.from(document.body.classList)) {
        if (cls.startsWith('artist-')) document.body.classList.remove(cls);
      }
      if (document.body.dataset.albumClass) {
        document.body.classList.remove(document.body.dataset.albumClass);
        delete document.body.dataset.albumClass;
      }
    }

    const coverImg = document.getElementById('album-cover-img') || document.querySelector('.album-detail-cover');
    const titleEl = document.getElementById('album-title-el') || document.querySelector('.album-detail-title');
    const subEl = document.getElementById('album-sub-el') || document.querySelector('.album-detail-sub');
    const dateEl = document.getElementById('album-date-el') || document.querySelector('.album-detail-info .small-text');
    const backLink = document.getElementById('album-back-link') || document.querySelector('main.center > a.back');
    const tracklistTitle = document.getElementById('album-tracklist-title') || document.querySelector('.album-tracklist-title');
    const platformsContainer = document.getElementById('album-platform-icons') || document.querySelector('.platform-icons');
    const tracklistContainer = document.getElementById('tracklist-table');
    const messageBox = document.getElementById('album-message-box');
    const messageText = document.getElementById('album-message-text');

    if (!album) {
      updatePageMeta({
        title: 'Projeto não encontrado | Pigpenfan',
        description: 'Projeto não encontrado no catálogo oficial Pigpenfan.'
      });
      if (coverImg) coverImg.style.display = 'none';
      if (titleEl) titleEl.textContent = 'PROJETO NÃO ENCONTRADO';
      if (subEl) subEl.style.display = 'none';
      if (dateEl) dateEl.style.display = 'none';
      if (platformsContainer) platformsContainer.style.display = 'none';
      if (tracklistTitle) tracklistTitle.style.display = 'none';
      if (messageBox) messageBox.style.display = 'none';
      if (backLink) {
        backLink.href = prefix ? prefix + 'index.html' : 'index.html';
        backLink.textContent = '← voltar ao início';
      }
      if (tracklistContainer) {
        tracklistContainer.innerHTML = `<div class="not-found-box"><p class="not-found-msg">Projeto não encontrado.</p><a href="${escapeHtml(prefix ? prefix + 'index.html' : 'index.html')}" class="back">← voltar ao início</a></div>`;
      }
      return;
    }

    if (coverImg) coverImg.style.display = '';
    if (subEl) subEl.style.display = '';
    if (dateEl) dateEl.style.display = '';
    if (tracklistTitle) tracklistTitle.style.display = '';

    // Metatags dinâmicas de SEO e Open Graph
    const metaTitle = `${album.title} - ${album.credit || 'Pigpenfan'}`;
    const metaDesc = (typeof album.message === 'string' && album.message.trim())
      ? `${album.title} (${album.type || 'Lançamento'}). ${album.message.substring(0, 150)}...`
      : `Ouça ${album.title} por ${album.credit || 'Pigpenfan'} no catálogo oficial Pigpenfan. Faixas, letras e links de streaming.`;
    const metaImg = album.cover ? prefix + album.cover : '';
    updatePageMeta({ title: metaTitle, description: metaDesc, image: metaImg, type: 'music.album' });

    if (typeof document !== 'undefined' && document.body) {
      if (album.artists && album.artists.length > 0) {
        document.body.classList.add(`artist-${album.artists[0]}`);
      }
      if (album.id) {
        document.body.classList.add(album.id);
        document.body.dataset.albumClass = album.id;
      }
    }

    if (album.cover) {
      updateFavicon(prefix + album.cover);
    }

    if (coverImg) {
      setImageWithPlaceholder(coverImg, album.cover ? prefix + album.cover : '', album.title || '');
    }

    if (titleEl) {
      titleEl.textContent = album.title || '';
    }

    if (subEl) {
      subEl.textContent = (album.credit || album.subtitle || '').toUpperCase();
    }

    if (dateEl) {
      const dateText = album.formattedDate ? album.formattedDate : (album.releaseDate ? formatDateBR(album.releaseDate) : 'Em Breve');
      dateEl.textContent = `LANÇAMENTO: ${dateText.toUpperCase()}`;
    }

    if (backLink) {
      if (album.artists && album.artists.length === 1 && SITE_DATA.artists && SITE_DATA.artists[album.artists[0]]) {
        const singleArtist = SITE_DATA.artists[album.artists[0]];
        backLink.href = prefix + getArtistPage(singleArtist);
        backLink.textContent = '← voltar ao artista';
      } else {
        backLink.href = prefix ? prefix + 'index.html' : 'index.html';
        backLink.textContent = '← voltar ao início';
      }
    }

    if (tracklistTitle) {
      tracklistTitle.textContent = `FAIXAS DO ${(album.type || 'ÁLBUM').toUpperCase()}`;
    }

    if (platformsContainer) {
      if (album.streaming && Object.keys(album.streaming).length > 0) {
        const platformMap = {
          youtube:  { label: "YouTube",     title: "Ouvir no YouTube",     icon: "assets/imagens/icones/youtube.svg" },
          spotify:  { label: "Spotify",     title: "Ouvir no Spotify",     icon: "assets/imagens/icones/spotify.svg" },
          apple:    { label: "Apple Music", title: "Ouvir na Apple Music", icon: "assets/imagens/icones/apple.svg" },
          bandcamp: { label: "Bandcamp",    title: "Ouvir no Bandcamp",    icon: "assets/imagens/icones/bandcamp.svg" }
        };
        const iconsHTML = Object.entries(album.streaming)
          .filter(([key, url]) => url && platformMap[key] && sanitizeUrl(url))
          .map(([key, url]) => {
            const info = platformMap[key];
            const safeUrl = escapeHtml(sanitizeUrl(url));
            const iconSrc = escapeHtml(sanitizeUrl(prefix + info.icon));
            return `
              <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(info.title)}">
                <img src="${iconSrc}" alt="${escapeHtml(info.label)}">
              </a>
            `;
          }).join('');
        platformsContainer.innerHTML = iconsHTML;
        platformsContainer.style.display = iconsHTML ? 'flex' : 'none';
      } else {
        platformsContainer.innerHTML = '';
        platformsContainer.style.display = 'none';
      }
    }

    if (tracklistContainer && album.tracks) {
      tracklistContainer.innerHTML = album.tracks.map((track, i) => {
        const num = String(i + 1).padStart(2, '0');
        const actionText = extractYoutubeId(track.youtube) ? 'OUVIR ▶' : 'VER LETRA ▶';
        const trackHref = escapeHtml(`${prefix}projetos/musicas/index.html?album=${encodeURIComponent(album.id)}&track=${encodeURIComponent(track.slug)}`);
        return `
          <a href="${trackHref}" class="track-row">
            <span class="track-num">${num}</span>
            <span class="track-title">${escapeHtml(track.title || '')}</span>
            <span class="track-action">${actionText}</span>
          </a>
        `;
      }).join('');
    }

    // Mensagem / Notas especiais do Álbum (abaixo da tracklist)
    const albumMsg = album.message || album.notes || album.description || '';
    if (messageBox && messageText) {
      if (typeof albumMsg === 'string' && albumMsg.trim()) {
        messageText.innerHTML = albumMsg.split(/\r?\n/).map(line => escapeHtml(line)).join('<br>');
        messageBox.style.display = 'block';
      } else if (Array.isArray(albumMsg) && albumMsg.length > 0) {
        messageText.innerHTML = albumMsg.map(line => escapeHtml(line)).join('<br>');
        messageBox.style.display = 'block';
      } else {
        messageBox.style.display = 'none';
      }
    }
  }

  // =========================================================
  // 6. RENDERIZADOR DO PLAYER DE MÚSICA (PÁGINAS DE FAIXAS)
  // =========================================================

  function renderSongPlayerPage() {
    if (getCurrentPage() !== 'song') return;

    const prefix = getDepthPrefix();
    const album = getCurrentAlbum();

    if (typeof document !== 'undefined' && document.body) {
      for (const cls of Array.from(document.body.classList)) {
        if (cls.startsWith('artist-')) document.body.classList.remove(cls);
      }
      if (document.body.dataset.albumClass) {
        document.body.classList.remove(document.body.dataset.albumClass);
        delete document.body.dataset.albumClass;
      }
    }

    const titleEl = document.getElementById('track-title');
    const artistEl = document.getElementById('track-artist');
    const lyricsEl = document.getElementById('track-lyrics');
    const video = document.getElementById('track-video');
    const videoWrapper = document.getElementById('track-video-wrapper');
    const placeholder = document.getElementById('track-placeholder');
    const albumInfoEl = document.getElementById('track-album-info') || document.querySelector('.album-detail-container > .small-text:not(#track-artist)');
    const backLink = document.getElementById('track-back-link') || document.querySelector('main.center > a.back');
    const trackNav = document.querySelector('.track-nav');

    if (!album || !album.tracks || album.tracks.length === 0) {
      updatePageMeta({
        title: 'Faixa não encontrada | Pigpenfan',
        description: 'Faixa não encontrada no catálogo oficial Pigpenfan.'
      });
      if (titleEl) titleEl.textContent = 'FAIXA NÃO ENCONTRADA';
      if (artistEl) {
        artistEl.textContent = '';
        artistEl.style.display = 'none';
      }
      if (lyricsEl) {
        lyricsEl.textContent = '';
        lyricsEl.style.display = 'none';
      }
      if (video) {
        video.removeAttribute('src');
        video.title = '';
      }
      if (videoWrapper) videoWrapper.style.display = 'none';
      if (placeholder) placeholder.style.display = 'none';
      if (trackNav) trackNav.style.display = 'none';
      if (backLink) {
        backLink.href = prefix ? prefix + 'index.html' : 'index.html';
        backLink.textContent = '← voltar ao início';
      }
      if (albumInfoEl) {
        albumInfoEl.innerHTML = '<div class="not-found-box"><p class="not-found-msg">Faixa não encontrada.</p></div>';
        albumInfoEl.style.display = 'block';
      }
      return;
    }

    if (artistEl) artistEl.style.display = '';
    if (albumInfoEl) albumInfoEl.style.display = '';

    const params = new URLSearchParams(location.search);
    const slug = params.get('track');

    const foundIdx = album.tracks.findIndex(t => t.slug === slug);
    const idx = foundIdx === -1 ? 0 : foundIdx;
    const track = album.tracks[idx];

    // Metatags dinâmicas de SEO e Open Graph
    const metaTitle = `${track.title} - ${album.title} | Pigpenfan`;
    const metaDesc = (typeof track.lyrics === 'string' && track.lyrics.trim())
      ? `Letra e player da faixa "${track.title}" do álbum "${album.title}". Ouça e confira a letra completa.`
      : `Ouça "${track.title}" do álbum "${album.title}" no Pigpenfan.`;
    const metaImg = album.cover ? prefix + album.cover : '';
    updatePageMeta({ title: metaTitle, description: metaDesc, image: metaImg, type: 'music.song' });

    if (typeof document !== 'undefined' && document.body) {
      if (album.artists && album.artists.length > 0) {
        document.body.classList.add(`artist-${album.artists[0]}`);
      }
      if (album.id) {
        document.body.classList.add(album.id);
        document.body.dataset.albumClass = album.id;
      }
    }

    if (album.cover) {
      updateFavicon(prefix + album.cover);
    }

    if (titleEl) titleEl.textContent = track.title || '';
    if (artistEl) artistEl.textContent = track.artist || '';
    if (lyricsEl) {
      const cleanLyrics = track.lyrics ? String(track.lyrics).trim() : '';
      lyricsEl.textContent = cleanLyrics;
      lyricsEl.style.display = cleanLyrics ? 'block' : 'none';
    }

    const placeholderImg = document.getElementById('track-placeholder-img') || (placeholder ? placeholder.querySelector('img') : null);
    if (placeholderImg) {
      setImageWithPlaceholder(placeholderImg, album.cover ? prefix + album.cover : '', album.title || '');
    }

    if (albumInfoEl) {
      const typeLabel = album.type || 'Álbum';
      const prodCredit = album.credit || track.artist || '';
      albumInfoEl.innerHTML = `${escapeHtml(typeLabel)}: ${escapeHtml(album.title || '')} <br> Written and produced by ${escapeHtml(prodCredit)}`;
    }

    if (backLink) {
      backLink.href = `${prefix}projetos/index.html?id=${encodeURIComponent(album.id)}`;
      backLink.textContent = '← voltar';
    }

    const ytId = extractYoutubeId(track.youtube);
    if (videoWrapper && placeholder) {
      if (ytId) {
        if (video) {
          video.src = `https://www.youtube.com/embed/${encodeURIComponent(ytId)}`;
          video.title = track.title || '';
        }
        videoWrapper.style.display = 'flex';
        placeholder.style.display = 'none';
      } else {
        if (video) {
          video.removeAttribute('src');
          video.title = '';
        }
        videoWrapper.style.display = 'none';
        placeholder.style.display = 'block';
      }
    }

    if (trackNav) {
      trackNav.style.display = album.tracks.length <= 1 ? 'none' : 'flex';
    }

    const prevTrack = album.tracks[(idx - 1 + album.tracks.length) % album.tracks.length];
    const nextTrack = album.tracks[(idx + 1) % album.tracks.length];

    const prevEl = document.getElementById('track-prev');
    const nextEl = document.getElementById('track-next');

    const queryFor = (t) => `?album=${encodeURIComponent(album.id)}&track=${encodeURIComponent(t.slug)}`;
    if (prevEl) prevEl.href = queryFor(prevTrack);
    if (nextEl) nextEl.href = queryFor(nextTrack);

    try {
      history.replaceState(null, '', queryFor(track));
    } catch (e) {
      // Ignora erro em contexto de arquivo local (file://)
    }
  }

  // =========================================================
  // 6. RENDERIZADOR E APLICADOR DE BACKGROUND DA PÁGINA
  // =========================================================

  function applyPageBackground() {
    if (typeof SITE_DATA === 'undefined') return;

    const defaultBg = SITE_DATA.defaultBackground || (SITE_DATA.brand && SITE_DATA.brand.background);
    const page = getCurrentPage();
    let bgUrl = defaultBg;

    if (page === 'artist') {
      const artistKey = getCurrentArtistKey();
      const artist = artistKey && SITE_DATA.artists ? SITE_DATA.artists[artistKey] : null;
      if (artist) {
        bgUrl = artist.background || defaultBg || artist.portrait;
      }
    } else if (page === 'album' || page === 'song') {
      const album = getCurrentAlbum();
      if (album) {
        bgUrl = album.background || defaultBg || album.cover;
      }
    } else {
      bgUrl = (SITE_DATA.brand && SITE_DATA.brand.background) || defaultBg;
    }

    if (!bgUrl) return;

    const resolvedBg = sanitizeUrl(resolveRelativePath(bgUrl));
    if (!resolvedBg) return;

    const safePath = encodeURI(resolvedBg);

    let bgOverlay = document.getElementById('page-bg-overlay');
    if (!bgOverlay && typeof document !== 'undefined' && document.body) {
      bgOverlay = document.createElement('div');
      bgOverlay.id = 'page-bg-overlay';
      document.body.prepend(bgOverlay);
    }

    if (bgOverlay) {
      bgOverlay.style.backgroundImage = `url("${safePath}")`;
      bgOverlay.classList.add('loaded');
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.setProperty('--bg-image', `url("${safePath}")`);
    }
  }

  // =========================================================
  // RENDERIZADOR DA SEÇÃO DE MERCH / PRODUTOS (CAROUSEL)
  // =========================================================

  function renderMerchSection() {
    const section = document.getElementById('merch') || document.getElementById('merch-section');
    if (!section || typeof SITE_DATA === 'undefined') return;

    const wrapper = document.getElementById('merch-carousel-wrapper');
    const notice = section.querySelector('.merch-notice');
    const items = Array.isArray(SITE_DATA.merch) ? SITE_DATA.merch : [];

    // Se ainda não há produtos cadastrados, exibe apenas "Em Breve"
    if (items.length === 0) {
      if (notice) notice.style.display = 'block';
      if (wrapper) wrapper.style.display = 'none';
      section.style.display = 'block';
      return;
    }

    // Quando houver produtos, renderiza o carrossel no mesmo estilo dos álbuns
    if (notice) notice.style.display = 'none';
    if (!wrapper) return;

    const prefix = getDepthPrefix();

    wrapper.innerHTML = `
      <div class="merch-track-container">
        <div class="merch-track-header">
          <span class="merch-counter">${items.length} ${items.length === 1 ? 'item' : 'itens'}</span>
          <div class="merch-track-nav">
            <button type="button" class="merch-track-btn" data-merch-scroll="-1" title="Anterior" aria-label="Itens anteriores">‹</button>
            <button type="button" class="merch-track-btn" data-merch-scroll="1" title="Próximo" aria-label="Próximos itens">›</button>
          </div>
        </div>
        <div class="merch-track" id="merch-track">
          ${items.map(item => {
            const safeLink = sanitizeUrl(item.link, true) || '#';
            const isExternal = safeLink.startsWith('http://') || safeLink.startsWith('https://');
            const imgSrc = item.image ? escapeHtml(sanitizeUrl(prefix + item.image)) : BLANK_IMG;
            const title = escapeHtml(item.title || '');
            const sub = escapeHtml(item.subtitle || item.status || 'Em Breve');
            return `
              <a href="${escapeHtml(safeLink)}" class="album-card merch-card" ${isExternal ? 'target="_blank" rel="noopener noreferrer"' : ''}>
                <img 
                  src="${imgSrc}" 
                  alt="${title}" 
                  class="album-card-cover img-placeholder"
                  loading="lazy"
                  decoding="async"
                >
                <span class="album-card-title">${title}</span>
                <span class="album-card-sub">${sub}</span>
              </a>
            `;
          }).join('')}
        </div>
      </div>
    `;
    wrapper.style.display = 'block';
    section.style.display = 'block';
    initImagePlaceholders(wrapper);

    window.SiteEngine = window.SiteEngine || {};
    window.SiteEngine.scrollMerch = function(direction) {
      const track = document.getElementById('merch-track');
      if (track) {
        track.scrollBy({ left: direction * 220, behavior: 'smooth' });
      }
    };

    if (!wrapper.dataset.merchBound) {
      wrapper.dataset.merchBound = '1';
      wrapper.addEventListener('click', (e) => {
        const target = e.target instanceof Element ? e.target : null;
        const btn = target ? target.closest('[data-merch-scroll]') : null;
        if (!btn) return;
        const dir = Number(btn.dataset.merchScroll);
        if (!Number.isNaN(dir)) {
          window.SiteEngine.scrollMerch(dir);
        }
      });
    }
  }

  // =========================================================
  // RENDERIZADOR DA PÁGINA SOBRE & CAROUSEL DE IMAGENS
  // =========================================================

  let activeGalleryId = null;
  let currentLightboxIdx = 0;
  let galleryEvents = [];
  let lastFocusedElement = null;

  function getActiveGalleryPhotos() {
    const event = galleryEvents.find(e => e.id === activeGalleryId);
    return event && Array.isArray(event.photos) ? event.photos : [];
  }

  function updateLightboxView() {
    const photos = getActiveGalleryPhotos();
    if (!photos || photos.length === 0) return;

    const item = photos[currentLightboxIdx];
    const prefix = getDepthPrefix();
    const imgPath = typeof item === 'string' ? item : (item.image || '');
    const imgEl = document.getElementById('lightbox-full-image');
    const counterEl = document.getElementById('lightbox-counter');

    if (imgEl) {
      setImageWithPlaceholder(imgEl, imgPath ? prefix + imgPath : '', `Foto ${currentLightboxIdx + 1} de ${photos.length}`);
    }
    if (counterEl) {
      counterEl.textContent = `${currentLightboxIdx + 1} / ${photos.length}`;
    }

    const carouselCounter = document.getElementById('gallery-carousel-counter');
    if (carouselCounter) {
      carouselCounter.textContent = `${currentLightboxIdx + 1} / ${photos.length}`;
    }
  }

  function openImageLightbox(arg1, arg2) {
    if (typeof arg1 === 'number') {
      currentLightboxIdx = arg1;
    } else if (typeof arg1 === 'string') {
      activeGalleryId = arg1;
      currentLightboxIdx = typeof arg2 === 'number' ? arg2 : 0;
    }

    const photos = getActiveGalleryPhotos();
    if (!photos || photos.length === 0) return;

    currentLightboxIdx = Math.max(0, Math.min(currentLightboxIdx, photos.length - 1));
    const modal = document.getElementById('image-lightbox-modal');
    if (!modal) return;

    if (modal.style.display !== 'flex' && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusedElement = document.activeElement;
    }

    const prevBtn = modal.querySelector('.lightbox-prev-btn');
    const nextBtn = modal.querySelector('.lightbox-next-btn');
    const navDisplay = photos.length <= 1 ? 'none' : 'flex';
    if (prevBtn) prevBtn.style.display = navDisplay;
    if (nextBtn) nextBtn.style.display = navDisplay;

    updateLightboxView();
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const closeBtn = modal.querySelector('.lightbox-close-btn');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      closeBtn.focus();
    }
  }

  function closeImageLightbox() {
    const modal = document.getElementById('image-lightbox-modal');
    if (!modal) return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    const imgEl = document.getElementById('lightbox-full-image');
    if (imgEl) {
      imgEl.classList.remove('is-loaded');
      imgEl.src = BLANK_IMG;
      imgEl.alt = '';
    }
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function' && lastFocusedElement.isConnected) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function prevLightboxImage() {
    const photos = getActiveGalleryPhotos();
    if (!photos || photos.length === 0) return;
    currentLightboxIdx = (currentLightboxIdx - 1 + photos.length) % photos.length;
    updateLightboxView();
  }

  function nextLightboxImage() {
    const photos = getActiveGalleryPhotos();
    if (!photos || photos.length === 0) return;
    currentLightboxIdx = (currentLightboxIdx + 1) % photos.length;
    updateLightboxView();
  }

  function scrollAboutGallery(direction) {
    const track = document.getElementById('gallery-carousel-track');
    if (!track) return;
    const card = track.querySelector('.gallery-carousel-card');
    const step = card ? (card.offsetWidth + 20) : 230;
    track.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  function scrollGallery(galleryId, direction) {
    if (galleryId && galleryId !== activeGalleryId) {
      switchGalleryEvent(galleryId);
    }
    scrollAboutGallery(direction);
  }

  function renderGalleryCards(photos, prefix, eventId) {
    if (!photos || photos.length === 0) {
      return '<p class="gallery-notice">Em Breve</p>';
    }
    const safeEventId = escapeHtml(eventId || '');
    return photos.map((item, index) => {
      const imgPath = typeof item === 'string' ? item : (item.image || '');
      const imgSrc = imgPath ? escapeHtml(sanitizeUrl(prefix + imgPath)) : BLANK_IMG;
      return `
        <div class="gallery-carousel-card" data-lightbox-event="${safeEventId}" data-lightbox-index="${index}" role="button" tabindex="0" title="Clique para ampliar" aria-label="Ampliar foto ${index + 1}">
          <div class="gallery-carousel-cover-wrap">
            <img 
              src="${imgSrc}" 
              alt="Foto ${index + 1}" 
              class="gallery-carousel-cover img-placeholder" 
              loading="lazy"
              decoding="async"
            >
          </div>
        </div>
      `;
    }).join('');
  }

  function switchGalleryEvent(eventId) {
    const event = galleryEvents.find(e => e.id === eventId);
    if (!event) return;
    activeGalleryId = eventId;

    galleryEvents.forEach(e => {
      const tab = document.getElementById(`gallery-tab-${e.id}`);
      if (tab) {
        const isSelected = e.id === eventId;
        tab.classList.toggle('active', isSelected);
        tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      }
    });

    const photos = Array.isArray(event.photos) ? event.photos : [];
    const prefix = getDepthPrefix();
    const track = document.getElementById('gallery-carousel-track');
    const counter = document.getElementById('gallery-carousel-counter');

    if (track) {
      track.innerHTML = renderGalleryCards(photos, prefix, event.id);
      initImagePlaceholders(track);
      track.scrollLeft = 0;
    }

    if (counter) {
      counter.textContent = photos.length > 0 ? `1 / ${photos.length}` : '0 / 0';
    }
  }

  function renderAboutGallery() {
    const wrapper = document.getElementById('about-gallery-carousel-wrapper');
    if (!wrapper || typeof SITE_DATA === 'undefined') return;

    if (Array.isArray(SITE_DATA.aboutGalleries)) {
      galleryEvents = SITE_DATA.aboutGalleries;
    } else if (Array.isArray(SITE_DATA.aboutGallery)) {
      galleryEvents = [{
        id: 'confraterniza-soul',
        title: 'Confraterniza Soul',
        formattedDate: '06/09/26',
        photos: SITE_DATA.aboutGallery
      }];
    } else {
      galleryEvents = [];
    }

    if (galleryEvents.length === 0) return;

    if (!activeGalleryId || !galleryEvents.some(e => e.id === activeGalleryId)) {
      activeGalleryId = galleryEvents[0].id;
    }

    const activeEvent = galleryEvents.find(e => e.id === activeGalleryId) || galleryEvents[0];
    const activePhotos = Array.isArray(activeEvent.photos) ? activeEvent.photos : [];
    const prefix = getDepthPrefix();

    wrapper.innerHTML = `
      <div class="gallery-carousel-header">
        <div class="gallery-event-tabs" role="tablist" aria-label="Selecione o show">
          ${galleryEvents.map((event) => {
            const safeId = escapeHtml(event.id || '');
            const formattedDate = event.formattedDate || (event.date ? formatDateBR(event.date) : '');
            return `
              <button type="button"
                class="gallery-event-tab-btn ${event.id === activeGalleryId ? 'active' : ''}"
                id="gallery-tab-${safeId}"
                role="tab"
                aria-controls="gallery-carousel-track"
                aria-selected="${event.id === activeGalleryId ? 'true' : 'false'}"
                data-gallery-event="${safeId}">
                <span class="gallery-tab-title">${escapeHtml(event.title || 'Show')}</span>
                ${formattedDate ? `<span class="gallery-tab-sep">&bull;</span><span class="gallery-tab-date">${escapeHtml(formattedDate)}</span>` : ''}
              </button>
            `;
          }).join('')}
        </div>

        <div class="gallery-carousel-controls">
          <span class="gallery-carousel-counter" id="gallery-carousel-counter">${activePhotos.length > 0 ? `1 / ${activePhotos.length}` : '0 / 0'}</span>
          <button type="button" class="gallery-carousel-btn" data-gallery-scroll="-1" title="Anterior" aria-label="Foto anterior">‹</button>
          <button type="button" class="gallery-carousel-btn" data-gallery-scroll="1" title="Próximo" aria-label="Próxima foto">›</button>
        </div>
      </div>

      <div class="gallery-carousel-track" id="gallery-carousel-track" role="tabpanel" tabindex="0" aria-label="Carrossel de fotos">
        ${renderGalleryCards(activePhotos, prefix, activeEvent.id)}
      </div>
    `;

    initImagePlaceholders(wrapper);

    if (!wrapper.dataset.galleryBound) {
      wrapper.dataset.galleryBound = '1';
      wrapper.addEventListener('click', (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        const tabBtn = target.closest('[data-gallery-event]');
        if (tabBtn) {
          window.SiteEngine.switchGalleryEvent(tabBtn.dataset.galleryEvent);
          return;
        }
        const scrollBtn = target.closest('[data-gallery-scroll]');
        if (scrollBtn) {
          const dir = Number(scrollBtn.dataset.galleryScroll);
          if (!Number.isNaN(dir)) window.SiteEngine.scrollAboutGallery(dir);
          return;
        }
        const photoCard = target.closest('[data-lightbox-index]');
        if (photoCard) {
          const idx = Number(photoCard.dataset.lightboxIndex);
          if (!Number.isNaN(idx)) {
            window.SiteEngine.openImageLightbox(photoCard.dataset.lightboxEvent, idx);
          }
        }
      });

      wrapper.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const target = e.target instanceof Element ? e.target : null;
        const photoCard = target ? target.closest('[data-lightbox-index]') : null;
        if (!photoCard) return;
        e.preventDefault();
        const idx = Number(photoCard.dataset.lightboxIndex);
        if (!Number.isNaN(idx)) {
          window.SiteEngine.openImageLightbox(photoCard.dataset.lightboxEvent, idx);
        }
      });
    }

    const track = document.getElementById('gallery-carousel-track');
    const counter = document.getElementById('gallery-carousel-counter');
    if (track && counter) {
      track.addEventListener('scroll', () => {
        const photos = getActiveGalleryPhotos();
        if (photos.length === 0) return;
        if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) {
          counter.textContent = `${photos.length} / ${photos.length}`;
          return;
        }
        const card = track.querySelector('.gallery-carousel-card');
        if (!card) return;
        const cardWidth = card.offsetWidth + 20;
        const idx = Math.min(photos.length - 1, Math.max(0, Math.round(track.scrollLeft / cardWidth)));
        counter.textContent = `${idx + 1} / ${photos.length}`;
      }, { passive: true });
    }
  }

  function renderAboutPage() {
    const gallery = document.getElementById('about-artists-gallery');
    if (gallery && typeof SITE_DATA !== 'undefined' && SITE_DATA.artists) {
      const prefix = getDepthPrefix();
      gallery.innerHTML = Object.values(SITE_DATA.artists).map(artist => {
        const href = escapeHtml(sanitizeUrl(prefix + getArtistPage(artist)));
        const portrait = escapeHtml(sanitizeUrl(prefix + (artist.portrait || `assets/imagens/icones/${artist.id}-icon.webp`)));
        const name = escapeHtml(artist.name || '');
        return `
          <a href="${href}" class="artist-image-card">
            <img 
              src="${portrait}" 
              alt="${name}" 
              class="artist-portrait img-placeholder"
              loading="lazy"
              decoding="async"
            >
            <span class="artist-card-title">${name}</span>
          </a>
        `;
      }).join('');
      initImagePlaceholders(gallery);
    }

    const textContainer = document.getElementById('about-text-container');
    if (textContainer && typeof SITE_DATA !== 'undefined' && SITE_DATA.aboutText) {
      const paragraphs = Array.isArray(SITE_DATA.aboutText)
        ? SITE_DATA.aboutText
        : SITE_DATA.aboutText
            .split(/\r?\n\s*\r?\n/)
            .map(p => p.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
      textContainer.innerHTML = paragraphs.map(paragraph => `<p class="about-text">${escapeHtml(paragraph)}</p>`).join('');
    }

    renderAboutGallery();
    bindLightboxEvents();
  }

  let _lightboxBound = false;

  function bindLightboxEvents() {
    if (_lightboxBound || typeof document === 'undefined') return;
    const modal = document.getElementById('image-lightbox-modal');
    if (!modal) return;
    _lightboxBound = true;

    modal.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : e.target?.parentElement;
      if (!target) return;
      if (target.closest('.lightbox-backdrop') || target.closest('.lightbox-close-btn')) {
        closeImageLightbox();
      } else if (target.closest('.lightbox-prev-btn')) {
        prevLightboxImage();
      } else if (target.closest('.lightbox-next-btn')) {
        nextLightboxImage();
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if (modal.style.display === 'none') return;
        if (e.key === 'Escape') {
          closeImageLightbox();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          prevLightboxImage();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          nextLightboxImage();
        }
      });
    }
  }

  // =========================================================
  // CARREGAMENTO DO BANCO DE DADOS UNIFICADO (CONTENT/DATA.JSON)
  // =========================================================

  let _dataPromise = null;

  async function ensureDataLoaded() {
    if (typeof SITE_DATA === 'undefined') window.SITE_DATA = {};
    if (SITE_DATA.artists && Object.keys(SITE_DATA.artists).length > 0 && Array.isArray(SITE_DATA.albums) && SITE_DATA.albums.length > 0) {
      return SITE_DATA;
    }
    if (_dataPromise) return _dataPromise;

    _dataPromise = (async () => {
      const prefix = getDepthPrefix();
      try {
        const res = await fetch(`${prefix}content/data.json`);
        if (res.ok) {
          const data = await res.json();
          // Mescla todas as entidades do JSON (config, brand, artists, albums, videos, merch, sobre)
          Object.assign(SITE_DATA, data);
        }
      } catch (err) {
        console.warn("Aviso: Falha ao carregar content/data.json via fetch.", err);
      }
      return SITE_DATA;
    })();

    return _dataPromise;
  }

  // =========================================================
  // ROTEAMENTO POR PÁGINA & INICIALIZAÇÃO
  // =========================================================

  const PAGE_RENDERERS = {
    home() {
      renderFeaturedVideosSection();
      renderRecentReleasesSection();
      renderHomeArtists();
      renderHomeCollaborations();
      renderMerchSection();
      renderHomeContacts();
    },
    artist: renderArtistPage,
    album: renderAlbumPage,
    song: renderSongPlayerPage,
    about: renderAboutPage
  };

  let _swRegistered = false;

  function registerServiceWorker() {
    if (_swRegistered || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    _swRegistered = true;

    const doRegister = () => {
      const prefix = getDepthPrefix();
      navigator.serviceWorker.register(prefix + 'sw.js')
        .then(() => {
          // Registrado com sucesso
        })
        .catch(() => {});
    };

    if (typeof document !== 'undefined' && document.readyState === 'complete') {
      doRegister();
    } else {
      window.addEventListener('load', doRegister, { once: true });
    }
  }

  if (typeof document !== 'undefined') {
    const renderCurrentPage = async () => {
      await ensureDataLoaded();
      renderTopNav();
      applyPageBackground();

      const renderer = PAGE_RENDERERS[getCurrentPage()];
      if (typeof renderer === 'function') {
        renderer();
      }

      initImagePlaceholders();
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderCurrentPage, { once: true });
    } else {
      renderCurrentPage();
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', renderCurrentPage);
    }

    registerServiceWorker();
  }

  function initImagePlaceholders(root) {
    const scope = root || document;
    scope.querySelectorAll('img.img-placeholder').forEach(img => {
      const src = img.getAttribute('src') || '';
      if (!src || src === BLANK_IMG) {
        img.classList.remove('is-loaded');
        return;
      }
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('is-loaded');
      } else if (img.complete && img.naturalWidth === 0) {
        handleImageError(img);
      } else if (img.dataset.placeholderBound !== '1') {
        img.dataset.placeholderBound = '1';
        img.addEventListener('load', () => handleImageLoad(img), { once: true });
        img.addEventListener('error', () => handleImageError(img), { once: true });
      }
    });
  }

  // Exportação global
  const SiteEngine = {
    handleImageLoad,
    handleImageError,
    sortItemsByDate,
    formatDateBR,
    getDepthPrefix,
    resolveRelativePath,
    getCurrentPage,
    getCurrentArtistKey,
    getCurrentAlbum,
    getSortedVideos,
    getSortedAlbums,
    getRecentReleases,
    applyPageBackground,
    renderTopNav,
    renderFeaturedVideosSection,
    renderRecentReleasesSection,
    renderHomeArtists,
    renderHomeCollaborations,
    renderHomeContacts,
    renderArtistPage,
    renderAlbumPage,
    renderSongPlayerPage,
    renderMerchSection,
    renderAboutPage,
    renderAboutGallery,
    switchGalleryEvent,
    scrollGallery,
    scrollAboutGallery,
    openImageLightbox,
    closeImageLightbox,
    prevLightboxImage,
    nextLightboxImage
  };

  if (typeof window !== 'undefined') {
    window.SiteEngine = Object.assign(window.SiteEngine || {}, SiteEngine);
  }

})();
