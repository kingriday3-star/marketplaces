import React, { useState, useRef, useEffect } from 'react';
import { User, Product } from '../types';
import {
  Search,
  List,
  ShoppingCart,
  Truck,
  RotateCcw,
  Check,
  ChevronRight,
  Globe,
  Download,
  X,
  Camera,
  Image as ImageIcon,
  Clock,
  Lock
} from 'lucide-react';
import { toBengaliNumber, formatTaka } from '../utils/bengali';
import {
  SupportedLanguage,
  LANGUAGES,
  t,
  getProductTitle,
  getCategoryName,
  resolveBaseLang
} from '../utils/i18n';
import { MenuDrawer } from './MenuDrawer';
import { BrandLockup } from './BrandLockup';

interface HeaderProps {
  currentUser: User | null;
  onLoginClick: () => void;
  onLogoutClick: () => void;
  onAdminPanelClick: () => void;
  onAgentPortalClick: () => void;
  onMyOrdersClick: () => void;
  onCartClick: () => void;
  onDownloadClick?: () => void;
  onUserProfileClick?: () => void;
  cartCount: number;
  orderCount: number;
  onSelectCategory: (cat: string) => void;
  activeCategory: string;
  theme?: 'light' | 'dark';
  onThemeToggle?: () => void;
  language?: SupportedLanguage;
  onLanguageChange?: (lang: SupportedLanguage) => void;
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  products?: Product[];
  onProductSelect?: (product: Product) => void;
  isOnline?: boolean;
  isMenuDrawerOpen?: boolean;
  onOpenMenuDrawer?: () => void;
  onCloseMenuDrawer?: () => void;
  onSearchClick?: () => void;
  onOpenLanguageSelector?: () => void;
  onOpenPrivacy?: () => void;
  onOpenGuarantee?: (tab: 'refund' | 'delivery') => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  onLoginClick,
  onLogoutClick,
  onAdminPanelClick,
  onAgentPortalClick,
  onMyOrdersClick,
  onCartClick,
  onDownloadClick,
  onUserProfileClick,
  cartCount,
  orderCount,
  onSelectCategory,
  activeCategory,
  theme = 'light',
  onThemeToggle,
  language = 'en',
  onLanguageChange,
  searchQuery = '',
  onSearchChange,
  products = [],
  onProductSelect,
  isOnline = true,
  isMenuDrawerOpen,
  onOpenMenuDrawer,
  onCloseMenuDrawer,
  onSearchClick,
  onOpenLanguageSelector,
  onOpenPrivacy,
  onOpenGuarantee
}) => {
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [internalCategoryDrawerOpen, setInternalCategoryDrawerOpen] = useState(false);

  const drawerOpen = isMenuDrawerOpen !== undefined ? isMenuDrawerOpen : internalCategoryDrawerOpen;
  const handleOpenDrawer = () => {
    if (onOpenMenuDrawer) onOpenMenuDrawer();
    else setInternalCategoryDrawerOpen(true);
  };
  const handleCloseDrawer = () => {
    if (onCloseMenuDrawer) onCloseMenuDrawer();
    else setInternalCategoryDrawerOpen(false);
  };

  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isCameraSheetOpen, setIsCameraSheetOpen] = useState(false);
  const [showSheetHistory, setShowSheetHistory] = useState(false);
  const [cameraToast, setCameraToast] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; term: string } | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const langContainerRef = useRef<HTMLDivElement>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement>(null);
  const albumPickerInputRef = useRef<HTMLInputElement>(null);

  const savedSearchHistory = React.useMemo(() => {
    if (!isCameraSheetOpen) return [];
    try {
      const raw = localStorage.getItem('marketplaces_recent_searches_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 8) as string[];
      }
    } catch {
      // ignore
    }
    return ['স্মার্ট ওয়াচ', 'টি-শার্ট', 'এয়ারবাডস'];
  }, [isCameraSheetOpen]);

  const handlePhotoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsCameraSheetOpen(false);
    setShowSheetHistory(false);

    // Honest photo search: we cannot recognise the picture itself, so show
    // the photo back with a name field (prefilled only when the file name
    // clearly hints at a product) and let the customer confirm the name.
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').toLowerCase();
    const keywordMap: Array<[RegExp, string]> = [
      [/watch|smart|clock|ঘড়ি/i, 'স্মার্ট ওয়াচ'],
      [/shirt|tshirt|polo|শার্ট|টি-শার্ট/i, 'শার্ট'],
      [/shoe|sneaker|boot|জুতা/i, 'জুতা'],
      [/bag|leather|backpack|ব্যাগ/i, 'ব্যাগ'],
      [/earbud|headphone|audio|mic|এয়ারবাড|হেডফোন/i, 'এয়ারবাডস'],
      [/dress|kurti|saree|women|কুর্তি|ড্রেস/i, 'কুর্তি'],
      [/phone|case|mobile|ফোন/i, 'গ্যাজেট']
    ];
    let guessedTerm = '';
    for (const [pattern, term] of keywordMap) {
      if (pattern.test(cleanName)) { guessedTerm = term; break; }
    }
    setPhotoPreview({ url: URL.createObjectURL(file), term: guessedTerm });
  };

  const closePhotoPreview = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview.url);
    setPhotoPreview(null);
  };

  const searchFromPhoto = () => {
    const term = photoPreview?.term.trim() || '';
    closePhotoPreview();
    if (term && onSearchChange) onSearchChange(term);
    if (onSearchClick) onSearchClick();
    else document.getElementById('product-catalog-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const activeLangObj = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  const baseLang = resolveBaseLang(language);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setShowSuggestions(false);
      }
      if (langContainerRef.current && !langContainerRef.current.contains(target)) {
        setIsLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  const searchSuggestions = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !products.length) return [];
    return products
      .filter((p) => {
        const title = getProductTitle(p, language).toLowerCase();
        const origTitle = p.title.toLowerCase();
        const titleEn = (p.titleEn || '').toLowerCase();
        const cat = p.category.toLowerCase();
        const catLocalized = getCategoryName(p.category, language).toLowerCase();
        const desc = p.description.toLowerCase();
        const descEn = (p.descriptionEn || '').toLowerCase();
        return (
          title.includes(q) ||
          origTitle.includes(q) ||
          titleEn.includes(q) ||
          cat.includes(q) ||
          catLocalized.includes(q) ||
          desc.includes(q) ||
          descEn.includes(q)
        );
      })
      .slice(0, 5);
  }, [searchQuery, products, language]);

  const categories = React.useMemo(
    () => [
      { id: 'সব পণ্য', label: getCategoryName('সব পণ্য', language) },
      { id: 'পুরুষ ফ্যাশন', label: getCategoryName('পুরুষ ফ্যাশন', language) },
      { id: 'নারী ফ্যাশন', label: getCategoryName('নারী ফ্যাশন', language) },
      { id: 'বাচ্চাদের ফ্যাশন', label: getCategoryName('বাচ্চাদের ফ্যাশন', language) },
      { id: 'গ্যাজেট ও ইলেকট্রনিক্স', label: getCategoryName('গ্যাজেট ও ইলেকট্রনিক্স', language) },
      { id: 'ব্যাগ ও লাগেজ', label: getCategoryName('ব্যাগ ও লাগেজ', language) },
      { id: 'হোম ও কিচেন', label: getCategoryName('হোম ও কিচেন', language) },
      { id: 'স্পোর্টস ও ফিটনেস', label: getCategoryName('স্পোর্টস ও ফিটনেস', language) },
      { id: 'অর্গানিক ও খাদ্যদ্রব্য', label: getCategoryName('অর্গানিক ও খাদ্যদ্রব্য', language) },
      { id: 'গহনা ও এক্সেসরিজ', label: getCategoryName('গহনা ও এক্সেসরিজ', language) }
    ],
    [language]
  );

  const handleSuggestionClick = (product: Product) => {
    if (onProductSelect) {
      onProductSelect(product);
    }
    setShowSuggestions(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      setShowSuggestions(false);
      const catalogEl = document.getElementById('product-catalog-section');
      if (catalogEl) {
        catalogEl.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors">
      {/* 1. Top Row */}
      <div className="max-w-6xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-2 sm:gap-4">
        
        {/* Brand Logo */}
        <div className="order-1 shrink-0 flex items-center gap-2 min-w-0">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onSelectCategory('সব পণ্য');
              if (onSearchChange) onSearchChange('');
            }}
            className="flex items-center gap-2 group cursor-pointer focus:outline-none"
            title="Market places"
          >
            <img
              src="/logo.png"
              alt="Market places"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0f1829] object-cover shadow-xs shrink-0 border border-slate-200/60 dark:border-slate-700"
            />
            <BrandLockup size="md" className="group-hover:opacity-90" />
          </a>

          <div
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
              isOnline
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span>{t(isOnline ? 'online' : 'offline', language)}</span>
          </div>
        </div>

        {/* Search Input */}
        <div ref={searchContainerRef} className="order-3 basis-full sm:order-2 sm:basis-auto flex-1 min-w-0 sm:max-w-lg relative">
          <div
            onClick={() => {
              setIsLangMenuOpen(false);
              setShowSuggestions(false);
              if (onSearchClick) {
                onSearchClick();
              }
            }}
            className="w-full flex items-center bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-750 rounded-full px-3.5 py-1.5 border-2 border-slate-300 dark:border-slate-700 focus-within:border-slate-950 dark:focus-within:border-white focus-within:bg-white dark:focus-within:bg-slate-900 transition-all shadow-xs cursor-pointer"
          >
            <Search className="w-4 h-4 text-slate-800 dark:text-slate-200 shrink-0 mr-2" />
            <input
              type="text"
              placeholder={t('searchPlaceholder', language)}
              value={searchQuery}
              onClick={(e) => {
                setIsLangMenuOpen(false);
                setShowSuggestions(false);
                if (onSearchClick) {
                  e.stopPropagation();
                  onSearchClick();
                }
              }}
              onFocus={() => {
                setIsLangMenuOpen(false);
                if (onSearchClick) {
                  onSearchClick();
                } else if (searchQuery.trim()) {
                  setShowSuggestions(true);
                }
              }}
              onChange={(e) => {
                if (onSearchChange) onSearchChange(e.target.value);
                setShowSuggestions(true);
              }}
              onKeyDown={handleSearchKeyDown}
              className="w-full text-xs sm:text-sm bg-transparent outline-none placeholder:text-slate-600 dark:placeholder:text-slate-400 font-bold text-slate-950 dark:text-white cursor-pointer select-text"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onSearchChange) onSearchChange('');
                  setShowSuggestions(false);
                }}
                className="p-1.5 rounded-full text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white transition-colors cursor-pointer"
                title={t('clearSearch', language)}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowSuggestions(false);
                setShowSheetHistory(false);
                setIsCameraSheetOpen(true);
              }}
              className="ms-1 ps-2.5 pe-1 py-1.5 border-s border-slate-300 dark:border-slate-600 rounded-e-full text-slate-700 hover:text-[#fb7701] dark:text-slate-200 dark:hover:text-[#fb7701] transition-colors cursor-pointer shrink-0"
              title={baseLang === 'bn' ? 'ছবি দিয়ে খুঁজুন' : 'Search by photo'}
              aria-label={baseLang === 'bn' ? 'ছবি দিয়ে খুঁজুন' : 'Search by photo'}
            >
              <Camera className="w-5 h-5 stroke-[2.2]" />
            </button>
          </div>

          {showSuggestions && searchQuery.trim() && (
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-850 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="p-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>
                  {t('search', language)} ({toBengaliNumber(searchSuggestions.length, language)})
                </span>
              </div>

              {searchSuggestions.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {searchSuggestions.map((prod) => (
                    <div
                      key={prod.id}
                      onClick={() => handleSuggestionClick(prod)}
                      className="p-2.5 flex items-center gap-3 hover:bg-orange-50/60 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                    >
                      <img
                        src={prod.image}
                        alt={getProductTitle(prod, language)}
                        className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {getProductTitle(prod, language)}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                          <span className="font-extrabold text-[#fb7701]">
                            {formatTaka(prod.price, language)}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            {getCategoryName(prod.category, language)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  
                  <div
                    onClick={() => {
                      setShowSuggestions(false);
                      const catalogEl = document.getElementById('product-catalog-section');
                      if (catalogEl) {
                        catalogEl.scrollIntoView({ behavior: 'smooth' });
                      }
                    }}
                    className="p-2.5 text-center text-xs font-bold text-[#fb7701] hover:bg-orange-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {t('viewAllProducts', language)} →
                  </div>
                </div>
              ) : (
                <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t('noProductsFound', language)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Action Icons */}
        <div className="order-2 sm:order-3 flex items-center gap-1 sm:gap-2 shrink-0 ms-auto sm:ms-0">
          <button
            type="button"
            onClick={() => {
              setIsLangMenuOpen(false);
              setShowSuggestions(false);
              handleOpenDrawer();
            }}
            className="hidden sm:flex items-center gap-1 px-1 sm:px-2 py-1.5 text-slate-700 dark:text-slate-200 hover:text-[#fb7701] rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={t('menu', language)}
          >
            <List className="w-5 h-5 sm:w-6 sm:h-6" />
            <span className="hidden sm:inline text-xs font-bold">{t('menu', language)}</span>
          </button>

          {/* Language Switcher */}
          {onLanguageChange && (
            <div ref={langContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowSuggestions(false);
                  setIsLangMenuOpen(!isLangMenuOpen);
                }}
                className="flex shrink-0 whitespace-nowrap items-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded-full bg-slate-100 hover:bg-orange-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-[#fb7701] text-xs font-bold transition-all cursor-pointer border border-slate-200 dark:border-slate-700 active:scale-95 shadow-2xs"
                title={t('langChange', language)}
              >
                <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="text-[11px] font-extrabold uppercase">
                  {baseLang==='bn'?'বাংলা':baseLang.toUpperCase()}
                </span>
                <span className="text-[8px] opacity-60">▼</span>
              </button>

              {isLangMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-750 flex items-center justify-between">
                    <span>{t('langChange', language)}</span>
                    <Globe className="w-3 h-3 text-[#fb7701]" />
                  </div>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {LANGUAGES.slice(0, 10).map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          onLanguageChange(l.code);
                          setIsLangMenuOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between hover:bg-orange-50 dark:hover:bg-slate-750 transition-colors cursor-pointer ${
                          language === l.code
                            ? 'text-[#fb7701] font-black bg-orange-50/70 dark:bg-slate-750'
                            : 'text-slate-700 dark:text-slate-200 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          <span data-no-translate className="truncate">{l.nativeName}</span>
                        </span>
                        {language === l.code && <Check className="w-3.5 h-3.5 text-[#fb7701] shrink-0" />}
                      </button>
                    ))}
                  </div>

                  {onOpenLanguageSelector && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsLangMenuOpen(false);
                        onOpenLanguageSelector();
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs font-bold text-[#fb7701] hover:bg-orange-50 dark:hover:bg-slate-750 border-t border-slate-100 dark:border-slate-750 flex items-center justify-between cursor-pointer"
                    >
                      <span>{t('viewAllLanguages', language)}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}


          {/* Shopping Cart Icon */}
          <button
            type="button"
            onClick={onCartClick}
            className="p-2 text-slate-700 dark:text-slate-200 hover:text-[#fb7701] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative cursor-pointer"
            title={t('shoppingCart', language)}
          >
            <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6" />
            {cartCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-[#fb7701] text-white text-[10px] font-black rounded-full flex items-center justify-center shadow-xs">
                {cartCount > 9 ? `${toBengaliNumber(9, language)}+` : toBengaliNumber(cartCount, language)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Horizontal Category Tabs */}
      <div className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 flex items-center gap-5 sm:gap-7 overflow-x-auto scrollbar-none whitespace-nowrap text-xs sm:text-sm font-bold">
          {categories.map((cat, index) => {
            const isSelected = index === 0 ? activeCategory === 'সব পণ্য' : activeCategory === cat.id;
            return (
              <a
                key={`${cat.id}-${index}`}
                href={cat.id === 'সব পণ্য' ? '/' : `/c/${encodeURIComponent(cat.id)}`}
                onClick={(e) => { e.preventDefault(); onSelectCategory(cat.id); }}
                className={`py-2 relative transition-colors cursor-pointer ${
                  isSelected
                    ? 'text-slate-950 dark:text-white font-extrabold text-xs sm:text-sm'
                    : 'text-slate-800 dark:text-slate-200 hover:text-[#fb7701] dark:hover:text-[#fb7701] font-bold text-xs sm:text-sm'
                }`}
              >
                <span>{cat.label}</span>
                {isSelected && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 dark:bg-white rounded-full" />
                )}
              </a>
            );
          })}
        </div>
      </div>

      {/* 3. Double Guarantee Strip */}
      <div className="bg-[#fff6ee] dark:bg-slate-850 border-y border-[#fed7aa] dark:border-slate-800 text-slate-950 dark:text-slate-100 text-xs py-2 px-3 sm:px-5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 text-xs font-bold overflow-x-auto whitespace-nowrap scrollbar-none">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#fb7701] shrink-0" />
            <div>
              <span className="font-extrabold text-slate-950 dark:text-white">{t('freeShipping', language)}</span>
              <span className="text-slate-700 dark:text-slate-300 ml-1.5 hidden sm:inline font-semibold">{t('specialForYou', language)}</span>
            </div>
          </div>

          <div className="w-px h-3.5 bg-slate-400 dark:bg-slate-600 shrink-0" />

          <button
            type="button"
            onClick={() => onOpenGuarantee?.('delivery')}
            className="flex items-center gap-2 text-left hover:opacity-80 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#fb7701] shrink-0" />
            <div>
              <span className="font-extrabold text-slate-950 dark:text-white">{t('deliveryGuarantee', language)}</span>
              <span className="text-slate-700 dark:text-slate-300 ml-1.5 hidden sm:inline font-semibold">{t('refundForIssue', language)}</span>
            </div>
          </button>
        </div>
      </div>

      {/* 4. Green Trust Bar */}
      <div className="bg-[#00965e] text-white text-[11px] sm:text-xs py-1.5 px-3 sm:px-5 font-semibold">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenGuarantee?.('refund')}
            className="flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
          >
            <span className="w-3.5 h-3.5 rounded-full bg-white text-[#00965e] flex items-center justify-center text-[10px] font-black">
              ✓
            </span>
            <span>{t('whyChoose', language)}</span>
          </button>
          <div className="flex items-center gap-3">
            {onDownloadClick && (
              <button
                type="button"
                onClick={onDownloadClick}
                className="hidden sm:flex items-center gap-1 text-emerald-100 hover:text-white underline font-bold cursor-pointer text-[11px]"
              >
                <Download className="w-3 h-3" />
                <span>{t('downloadApp', language)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (onOpenPrivacy) onOpenPrivacy();
                else onSelectCategory('সব পণ্য');
              }}
              className="flex items-center gap-0.5 text-emerald-100 hover:text-white transition-colors cursor-pointer"
            >
              <span>{t('securePrivacy', language)}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 5. Sliding Navigation Menu Drawer */}
      <MenuDrawer
        isOpen={drawerOpen}
        onClose={handleCloseDrawer}
        currentUser={currentUser}
        onLoginClick={onLoginClick}
        onLogoutClick={onLogoutClick}
        onAdminPanelClick={onAdminPanelClick}
        onAgentPortalClick={onAgentPortalClick}
        onMyOrdersClick={onMyOrdersClick}
        onCartClick={onCartClick}
        onDownloadClick={onDownloadClick}
        onUserProfileClick={onUserProfileClick}
        cartCount={cartCount}
        orderCount={orderCount}
        onSelectCategory={onSelectCategory}
        activeCategory={activeCategory}
        theme={theme}
        onThemeToggle={onThemeToggle}
        language={language}
        onLanguageChange={onLanguageChange}
        onOpenLanguageSelector={onOpenLanguageSelector}
        isOnline={isOnline}
      />

      {/* Hidden inputs for Take photo & Select from album */}
      <input
        ref={cameraCaptureInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoFileSelected}
        className="hidden"
      />
      <input
        ref={albumPickerInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoFileSelected}
        className="hidden"
      />

      {/* Camera / Visual Search Bottom Action Sheet (Screenshot 6) */}
      {isCameraSheetOpen && (
        <div
          className="mp-modal-root mp-sheet fixed inset-0 z-[100005] bg-black/55 backdrop-blur-xs flex items-end justify-center p-0 sm:p-4 animate-in fade-in duration-150"
          onClick={() => setIsCameraSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl border-t sm:border border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom duration-200 text-slate-900 dark:text-slate-100"
          >
            {/* Encrypted Privacy Header */}
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="w-8" />
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {baseLang === 'bn'
                    ? 'সকল তথ্য নিরাপদ ও এনক্রিপ্টেড থাকবে'
                    : 'All data will be encrypted'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsCameraSheetOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                aria-label={t('close', language)}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Action Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <button
                type="button"
                onClick={() => cameraCaptureInputRef.current?.click()}
                className="w-full py-4 px-5 flex items-center justify-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[52px]"
              >
                <Camera className="w-5 h-5" />
                <span>{baseLang === 'bn' ? 'ছবি তুলুন' : 'Take photo'}</span>
              </button>

              <button
                type="button"
                onClick={() => albumPickerInputRef.current?.click()}
                className="w-full py-4 px-5 flex items-center justify-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[52px]"
              >
                <ImageIcon className="w-5 h-5" />
                <span>{baseLang === 'bn' ? 'অ্যালবাম থেকে বাছাই করুন' : 'Select from album'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSheetHistory(!showSheetHistory)}
                className="w-full py-4 px-5 flex items-center justify-center gap-2.5 text-sm font-bold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[52px]"
              >
                <Clock className="w-5 h-5" />
                <span>{baseLang === 'bn' ? 'সার্চ হিস্ট্রি' : 'Search history'}</span>
              </button>
            </div>

            {showSheetHistory && savedSearchHistory.length > 0 && (
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-850 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-center gap-2">
                {savedSearchHistory.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setIsCameraSheetOpen(false);
                      if (onSearchChange) onSearchChange(term);
                      if (onSearchClick) onSearchClick();
                    }}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:border-[#fb7701] cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            )}

            {/* Cancel Button */}
            <div className="border-t-4 border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsCameraSheetOpen(false)}
                className="w-full py-4 text-sm font-extrabold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer min-h-[52px]"
              >
                {baseLang === 'bn' ? 'বাতিল করুন' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo preview: confirm product name, then search (no fake image recognition) */}
      {photoPreview && (
        <div className="mp-modal-root mp-sheet fixed inset-0 z-[100006] bg-black/55 backdrop-blur-xs flex items-end justify-center p-0 sm:p-4" onClick={closePhotoPreview}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-4 shadow-2xl text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black">{baseLang === 'bn' ? 'ছবি দিয়ে খুঁজুন' : 'Search by photo'}</h2>
              <button type="button" onClick={closePhotoPreview} aria-label={t('close', language)} className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <img src={photoPreview.url} alt="" className="w-full max-h-56 object-contain rounded-2xl bg-slate-100 dark:bg-slate-800" />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
              {baseLang === 'bn'
                ? 'ছবির পণ্যটার নাম লিখুন, সেই নামে দোকানে খুঁজে দিচ্ছি।'
                : 'Write the product name in the photo and we will search the shop for it.'}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                value={photoPreview.term}
                onChange={(e) => setPhotoPreview({ ...photoPreview, term: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') searchFromPhoto(); }}
                placeholder={baseLang === 'bn' ? 'যেমন: স্মার্ট ওয়াচ' : 'e.g. smart watch'}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-full border-2 border-slate-300 dark:border-slate-600 bg-transparent text-sm font-bold outline-none focus:border-[#fb7701]"
              />
              <button type="button" onClick={searchFromPhoto} className="shrink-0 px-5 py-2.5 rounded-full bg-[#fb7701] text-white text-sm font-black cursor-pointer active:scale-95">
                {baseLang === 'bn' ? 'খুঁজুন' : 'Search'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[100006] bg-slate-900 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl pointer-events-none">
          {cameraToast}
        </div>
      )}
    </header>
  );
};
