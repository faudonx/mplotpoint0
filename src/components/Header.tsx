import { useState, useEffect, useRef } from 'react';
import { Search, ChevronDown, List, LogOut, Film, Tv, Menu, X as CloseIcon } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { tmdb, getTmdbImageUrl } from '../lib/tmdb';
import { jikan } from '../lib/jikan';
import { MediaPoster } from './MediaPoster';
import { PWAInstallButton } from './PWAInstallButton';

export function Header({
  user,
  onOpenAuth,
  onOpenWatchlist,
  onOpenDetail,
  onGoHome,
  onShowConfirm,
  onNotify,
}: any) {
  const [scrolled, setScrolled] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [userData, setUserData] = useState<any>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const nextScrolled = window.scrollY > 40;
          setScrolled((prev) => (prev !== nextScrolled ? nextScrolled : prev));
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!user) {
      setUserData(null);
      return;
    }
    let cancelled = false;
    const fetchUserData = async () => {
      try {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (!cancelled && userDoc.exists()) {
          setUserData(userDoc.data());
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.GET, `users/${user.uid}`);
      }
    };
    fetchUserData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      setIsSearchDropdownOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      setIsSearchDropdownOpen(true);
      try {
        const [tmdbRes, jikanRes] = await Promise.allSettled([
          tmdb.searchMulti(trimmed, controller.signal),
          jikan.searchAnime(trimmed, controller.signal),
        ]);

        if (controller.signal.aborted) return;

        let combined: any[] = [];
        if (tmdbRes.status === 'fulfilled' && tmdbRes.value?.results) {
          combined = tmdbRes.value.results
            .filter((item: any) => item.media_type === 'movie' || item.media_type === 'tv')
            .slice(0, 5)
            .map((item: any) => ({ ...item, source: 'tmdb' }));
        }

        if (jikanRes.status === 'fulfilled' && Array.isArray(jikanRes.value)) {
          const existingTitles = new Set(
            combined.map((c) => (c.title || c.name || '').toLowerCase())
          );
          const jikanMapped = jikanRes.value
            .filter((item: any) => !existingTitles.has((item.title || '').toLowerCase()))
            .slice(0, 3)
            .map((item: any) => ({
              id: item.mal_id,
              mal_id: item.mal_id,
              title: item.title_english || item.title,
              poster_path: item.images?.jpg?.image_url || null,
              media_type: 'tv',
              first_air_date: item.aired?.from,
              source: 'jikan',
            }));
          combined = [...combined, ...jikanMapped];
        }

        setSearchResults(combined);
      } catch (e: any) {
        if (e?.name !== 'AbortError') {
          console.warn('Search request failed:', e);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchResults([]);
        setIsSearchDropdownOpen(false);
        if (window.innerWidth < 768) setIsSearchExpanded(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowDropdown(false);
      }
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target) &&
        !mobileMenuButtonRef.current?.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
        setShowDropdown(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleLogout = () => {
    onShowConfirm(
      'Log Out',
      'Are you sure you want to log out of your account?',
      'warning',
      async () => {
        try {
          await signOut(auth);
          onNotify?.('Signed out successfully', 'info');
        } catch {
          onNotify?.('Failed to sign out. Please try again.', 'error');
        }
      }
    );
  };

  const handleSelectSearchResult = async (item: any) => {
    setSearchQuery('');
    setSearchResults([]);
    setIsSearchDropdownOpen(false);
    setIsSearchExpanded(false);

    const mediaType = item.media_type === 'movie' ? 'movie' : 'tv';
    if (item.source === 'jikan') {
      try {
        const tmdbMatch = await tmdb.findBestMatch(item.title, 'tv');
        if (tmdbMatch?.id) {
          onOpenDetail(tmdbMatch.id, 'tv', { malId: item.mal_id });
          return;
        }
      } catch {
        // Fall through to MAL-only detail view
      }
      onOpenDetail(item.mal_id, 'tv', { malId: item.mal_id, jikanOnly: true });
      return;
    }

    onOpenDetail(item.id, mediaType);
  };

  const nickname = userData?.nickname || user?.email?.split('@')[0] || 'User';
  const initial = nickname.charAt(0).toUpperCase();

  return (
    <header
      className={`fixed top-0 left-0 right-0 w-full h-14 md:h-16 z-[11000] transition-colors duration-200 flex items-center justify-between px-4 md:px-12 lg:px-16 gap-3 md:gap-6 border-b ${
        scrolled
          ? 'bg-[#050a10] border-white/10 shadow-[0_4px_20px_rgba(0,0,0,0.45)]'
          : 'bg-[#050a10]/95 border-white/[0.06]'
      }`}
    >
      {/* Zone 1: Single-element Brand Wordmark */}
      {!isSearchExpanded && (
        <a
          href="/"
          className="font-display text-lg sm:text-xl md:text-2xl font-extrabold tracking-tight text-white hover:text-accent transition-colors whitespace-nowrap shrink-0"
          onClick={(e) => {
            e.preventDefault();
            onGoHome();
          }}
        >
          MPlot<span className="text-accent">Point</span>
        </a>
      )}

      {/* Zone 2: Clean single-line Navigation Links */}
      <nav className="hidden md:flex gap-7 items-center text-sm font-medium">
        {[
          { id: 'movies', label: 'Movies' },
          { id: 'tv', label: 'TV Shows' },
          { id: 'anime', label: 'Anime' },
          { id: 'kdrama', label: 'K-Drama' },
        ].map((nav) => (
          <a
            key={nav.id}
            href={`#${nav.id}`}
            className="text-text-secondary hover:text-white transition-colors relative group py-1 whitespace-nowrap shrink-0"
            onClick={(e) => {
              e.preventDefault();
              onGoHome(nav.id);
            }}
          >
            {nav.label}
            <span className="absolute bottom-0 left-0 w-full h-0.5 bg-accent scale-x-0 origin-left transition-transform duration-200 group-hover:scale-x-100" />
          </a>
        ))}
      </nav>

      {/* Zone 3: Search + Account Action */}
      <div className="flex items-center gap-2 md:gap-4 flex-1 justify-end min-w-0">
        {/* Search Bar */}
        <div
          className={`relative ${
            isSearchExpanded ? 'flex-1 w-full' : 'w-11 md:w-64 lg:w-72'
          }`}
          ref={searchRef}
        >
          <div
            className={`search-bar-focus-within bg-surface border border-white/10 rounded-full flex items-center gap-2 transition-colors duration-200 min-h-[40px] md:min-h-[38px] ${
              isSearchExpanded
                ? 'px-3.5 py-1.5 w-full'
                : 'justify-center md:justify-start w-11 h-10 md:w-full md:px-4 md:py-1.5'
            }`}
            onClick={() => {
              if (window.innerWidth < 768) {
                setIsMenuOpen(false);
                setShowDropdown(false);
                setIsSearchExpanded(true);
              }
            }}
          >
            <Search className="text-text-secondary w-4 h-4 cursor-pointer shrink-0" />
            <input
              type="text"
              placeholder="Search movies, shows, anime..."
              aria-label="Search movies, shows, and anime"
              className={`bg-transparent border-none text-white outline-none w-full text-base md:text-sm placeholder:text-text-secondary/60 ${
                isSearchExpanded ? 'block' : 'hidden md:block'
              }`}
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length >= 2) setIsSearchDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsSearchDropdownOpen(false);
                  setSearchResults([]);
                  setIsSearchExpanded(false);
                }
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus={isSearchExpanded}
            />
            {isSearchExpanded && (
              <button
                type="button"
                aria-label="Close search"
                className="text-text-secondary hover:text-white md:hidden min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSearchExpanded(false);
                  setIsSearchDropdownOpen(false);
                  setSearchQuery('');
                  setSearchResults([]);
                }}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            )}
          </div>

          {isSearchDropdownOpen && searchQuery.trim().length >= 2 && (
            <>
              <div
                className="fixed inset-0 z-[10990] bg-transparent"
                onClick={() => {
                  setIsSearchDropdownOpen(false);
                  setSearchResults([]);
                  setIsSearchExpanded(false);
                }}
              />
              <div className="fixed left-4 right-4 top-[60px] md:absolute md:left-auto md:right-0 md:top-full md:w-[380px] max-h-[65vh] md:max-h-[420px] overflow-y-auto bg-modal-bg border border-white/10 rounded-xl md:mt-2 z-[11010] shadow-[0_16px_40px_rgba(0,0,0,0.65)] animate-slideDown">
                {isSearching && searchResults.length === 0 ? (
                  <div className="p-4 text-sm text-text-secondary text-center">Searching...</div>
                ) : !isSearching && searchResults.length === 0 ? (
                  <div className="p-5 text-sm text-text-secondary text-center">
                    No titles found for &ldquo;{searchQuery.trim()}&rdquo;.
                  </div>
                ) : (
                  searchResults.map((item) => {
                    const isJikan = item.source === 'jikan';
                    const title = item.title || item.name;
                    const date = item.release_date || item.first_air_date;
                    const year = date ? date.slice(0, 4) : '';
                    const mediaType = item.media_type === 'movie' ? 'movie' : 'tv';
                    const poster = isJikan
                      ? item.poster_path
                      : getTmdbImageUrl(item.poster_path, 'w92');

                    return (
                      <button
                        key={`${item.source}-${item.id}`}
                        type="button"
                        className="w-full flex items-center gap-3 p-3 min-h-[64px] cursor-pointer border-b border-white/[0.06] last:border-b-0 transition-colors hover:bg-white/[0.06] text-left bg-transparent"
                        onClick={() => handleSelectSearchResult(item)}
                      >
                        <div className="w-10 h-[60px] rounded-md overflow-hidden shrink-0 bg-surface">
                          <MediaPoster src={poster} alt={title} mediaType={mediaType} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm mb-1 truncate text-text-primary">
                            {title}
                          </div>
                          <div className="text-xs text-text-secondary flex items-center gap-1.5 tabular-nums">
                            {mediaType === 'movie' ? (
                              <Film className="w-3 h-3 shrink-0" />
                            ) : (
                              <Tv className="w-3 h-3 shrink-0" />
                            )}
                            <span>{mediaType === 'movie' ? 'Movie' : 'TV Series'}</span>
                            {year && <span>· {year}</span>}
                            {isJikan && <span className="text-accent font-medium">· Anime</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        {!isSearchExpanded && <PWAInstallButton variant="header" />}

        {/* User Menu */}
        <div className={`shrink-0 ${isSearchExpanded ? 'hidden' : 'block'}`} ref={userMenuRef}>
          {user ? (
            <div className="relative">
              <button
                type="button"
                className={`flex items-center gap-2 bg-surface px-2.5 md:px-3 min-h-[40px] rounded-full cursor-pointer border transition-colors duration-200 whitespace-nowrap ${
                  showDropdown ? 'border-accent' : 'border-white/10 hover:border-white/25'
                }`}
                onClick={() => {
                  setIsMenuOpen(false);
                  setShowDropdown((prev) => !prev);
                }}
              >
                {userData?.photoURL ? (
                  <img
                    src={userData.photoURL}
                    alt="Avatar"
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-accent flex items-center justify-center font-bold text-xs text-white">
                    {initial}
                  </div>
                )}
                <span className="text-sm font-medium hidden lg:block max-w-[120px] truncate">
                  {nickname}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-text-secondary transition-transform duration-200 ${
                    showDropdown ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showDropdown && (
                <div className="absolute top-[calc(100%+0.5rem)] right-0 w-[240px] bg-modal-bg border border-white/10 rounded-xl p-1.5 z-[11010] shadow-[0_16px_40px_rgba(0,0,0,0.6)] animate-slideDown">
                  <div className="px-3 py-2.5 border-b border-white/[0.08] mb-1">
                    <div className="font-semibold text-sm truncate text-white">{nickname}</div>
                    <div className="text-xs text-text-secondary truncate">{user.email}</div>
                  </div>

                  <button
                    type="button"
                    className="w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-lg cursor-pointer transition-colors text-sm text-text-primary hover:bg-white/[0.06] text-left"
                    onClick={() => {
                      setShowDropdown(false);
                      onOpenWatchlist();
                    }}
                  >
                    <List className="w-4 h-4 text-accent shrink-0" />
                    <span>My Watchlist</span>
                  </button>

                  <button
                    type="button"
                    className="w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-lg cursor-pointer transition-colors text-sm text-red-400 hover:bg-red-500/10 text-left mt-0.5"
                    onClick={() => {
                      setShowDropdown(false);
                      handleLogout();
                    }}
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="bg-accent text-white px-4 md:px-5 min-h-[40px] rounded-full font-semibold text-xs md:text-sm cursor-pointer transition-opacity duration-200 hover:opacity-90 whitespace-nowrap shrink-0"
              onClick={onOpenAuth}
            >
              Login
            </button>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          ref={mobileMenuButtonRef}
          type="button"
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMenuOpen}
          aria-controls="mobile-nav-menu"
          className={`md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-surface border border-white/10 text-white cursor-pointer ${
            isSearchExpanded ? 'hidden' : 'flex'
          }`}
          onClick={() => {
            setShowDropdown(false);
            setIsMenuOpen((prev) => !prev);
          }}
        >
          {isMenuOpen ? <CloseIcon className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {isMenuOpen && (
        <div
          id="mobile-nav-menu"
          ref={mobileMenuRef}
          className="fixed top-[60px] left-4 right-4 bg-modal-bg border border-white/10 rounded-xl p-2 z-[11010] shadow-[0_16px_40px_rgba(0,0,0,0.65)] animate-slideDown md:hidden"
        >
          <div className="flex flex-col gap-1">
            {[
              { id: 'movies', label: 'Movies' },
              { id: 'tv', label: 'TV Shows' },
              { id: 'anime', label: 'Anime' },
              { id: 'kdrama', label: 'K-Drama' },
            ].map((nav) => (
              <a
                key={nav.id}
                href={`#${nav.id}`}
                className="flex items-center justify-between px-3 min-h-[44px] rounded-lg text-sm font-medium hover:bg-white/[0.06] transition-colors"
                onClick={(e) => {
                  e.preventDefault();
                  setIsMenuOpen(false);
                  onGoHome(nav.id);
                }}
              >
                <span>{nav.label}</span>
                <ChevronDown className="-rotate-90 w-4 h-4 text-text-secondary" />
              </a>
            ))}
            <div className="border-t border-white/[0.08] mt-1 pt-1 empty:hidden">
              <PWAInstallButton variant="menu" onActionDone={() => setIsMenuOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
