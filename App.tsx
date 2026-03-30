import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { 
  Plus, X, Search, Trash2, Edit2, LogOut, ArrowRight, Check, Play, Wand2, Sparkles, Volume2, Monitor
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';
import { db } from './firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import './index.css';
import { getEntries, saveEntries, addEntry, deleteEntry, updateEntry, getUser, saveUser, logoutUser } from './storage';

import type { JournalEntry, UserProfile } from './types';

// --- FIREBASE SYNC HELPERS ---

const saveToFirebase = async (entries: JournalEntry[], user: UserProfile) => {
  try {
    const userDocRef = doc(db, 'users', user.uniqueCode);
    await setDoc(userDocRef, {
      user: {
        username: user.username,
        avatar: user.avatar,
        uniqueCode: user.uniqueCode
      },
      entries: entries,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (err) {
    console.error('Error saving to Firebase:', err);
  }
};

const loadFromFirebase = async (code: string): Promise<{ user: UserProfile, entries: JournalEntry[] } | null> => {
  try {
    const userDocRef = doc(db, 'users', code.toUpperCase());
    const docSnap = await getDoc(userDocRef);
    
    if (docSnap.exists()) {
      return docSnap.data() as { user: UserProfile, entries: JournalEntry[] };
    }
    return null;
  } catch (err) {
    console.error('Error loading from Firebase:', err);
    return null;
  }
};

// --- UTILS ---
const getYoutubeId = (url: string): string | null => {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
};

const getVimeoId = (url: string): string | null => {
  const match = url.match(/(?:www\.|player\.)?vimeo.com\/(?:channels\/(?:\w+\/)?|groups\/(?:[^\/]*)\/videos\/|album\/(?:\d+)\/video\/|video\/|)(\d+)(?:$|\/|\?)/);
  return match ? match[1] : null;
};

const extractVideoLinks = (text: string): string[] => {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const matches = text.match(urlRegex) || [];
  return matches.filter(url => getYoutubeId(url) !== null || getVimeoId(url) !== null);
};

const getVideoThumbnail = (url: string): string => {
  const ytId = getYoutubeId(url);
  if (ytId) return `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`;
  
  const vimeoId = getVimeoId(url);
  if (vimeoId) return `https://vumbnail.com/${vimeoId}.jpg`;
  
  return '';
};

const HighlightText: React.FC<{ text: string }> = ({ text }) => {
  // Matches URLs, hashtags (#), mentions (@), double quotes (""), single quotes (''), and asterisks (*)
  const regex = /((?:https?:\/\/[^\s]+)|(?:#[#\w\d_]+)|(?:@[\w\d_]+)|(?:"[^"]*")|(?:'[^']*')|(?:\*[^*]+\*))/g;
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        const isUrl = part.startsWith('http');
        const isTag = part.startsWith('#');
        const isMention = part.startsWith('@');
        const isDQuote = part.startsWith('"') && part.endsWith('"');
        const isSQuote = part.startsWith("'") && part.endsWith("'");
        const isAsterisk = part.startsWith('*') && part.endsWith('*');
        
        if (isUrl || isTag || isMention || isDQuote || isSQuote || isAsterisk) {
          let color = '#6366f1'; // Default URL color
          if (isTag) color = '#8b5cf6';
          if (isMention) color = '#3b82f6';
          if (isDQuote) color = '#ec4899';
          if (isSQuote) color = '#f59e0b';
          if (isAsterisk) color = '#10b981';

          const commonProps = {
            key: i,
            'data-keyword': part,
            style: { 
              color, 
              fontWeight: 'bold' as const, 
              overflowWrap: 'anywhere' as const,
              transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
              display: 'inline-block'
            }
          };

          if (isUrl) {
            return (
              <a
                {...commonProps}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="hover:underline transition-all duration-300"
              >
                {part}
              </a>
            );
          }
          return (
            <span {...commonProps}>
              {part}
            </span>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
};

const prepareTextForSpeech = (text: string) => {
  return text
    // Skip URLs entirely for a cleaner reading experience
    .replace(/(?:https?:\/\/|www\.)[^\s]+/gi, '')
    // Replace underscores with space so they aren't read aloud
    .replace(/_/g, ' ')
    // Remove emojis so they are not read aloud
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\b(?:e\.g\.|eg)\b/gi, 'example')
    .replace(/\bb\/w\b/gi, 'between')
    .replace(/\betc\.?\b/gi, 'etcetera')
    .replace(/\b(?:i\.e\.|ie)\b/gi, 'that is')
    .replace(/\bvs\.?\b/gi, 'versus')
    .replace(/\basap\b/gi, 'as soon as possible')
    .replace(/\bfyi\b/gi, 'for your information')
    .replace(/\btbh\b/gi, 'to be honest')
    .replace(/\blmk\b/gi, 'let me know')
    .replace(/\bbtw\b/gi, 'by the way')
    .replace(/\bw\/o\b/gi, 'without')
    .replace(/\bw\//gi, 'with ')
    .replace(/\bwdym\b/gi, 'what do you mean')
    .replace(/\bidk\b/gi, 'I dont know');
};


// --- COMPONENTS ---

const FloatingActionButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    onClick={onClick}
    className="fixed bottom-8 right-8 w-14 h-14 bg-textDark text-white rounded-full flex items-center justify-center shadow-[0_10px_40px_rgba(0,0,0,0.15)] hover:scale-105 hover:shadow-[0_15px_45px_rgba(0,0,0,0.2)] transition-all duration-300 z-50 group"
    aria-label="Add new entry"
  >
    <Plus className="w-6 h-6 transition-transform duration-300 group-hover:rotate-90" />
  </button>
);

// --- FLOATING NOTE COMPONENT ---

const FloatingNoteUI: React.FC<{
  content: string;
  onContentChange: (val: string) => void;
  onClose: () => void;
  onSyncToEntry?: () => void;
  isExternal?: boolean;
}> = ({ content, onContentChange, onClose, onSyncToEntry, isExternal }) => {
  const [isMagicPenActive, setIsMagicPenActive] = useState(false);
  const [synced, setSynced] = useState(false);
  const [keywords, setKeywords] = useState<{ text: string, type: string }[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isMagicPenActive) {
      setKeywords([]);
      return;
    }
    const regex = /((?:https?:\/\/[^\s]+)|(?:#[#\w\d_]+)|(?:@[\w\d_]+)|(?:"[^"]*")|(?:'[^']*')|(?:\*[^*]+\*))/g;
    const matches = content.match(regex) || [];
    const uniqueKeywords = Array.from(new Set(matches)).map(text => {
      let type = 'url';
      if (text.startsWith('#')) type = 'hashtag';
      else if (text.startsWith('@')) type = 'mention';
      else if (text.startsWith('"')) type = 'dquote';
      else if (text.startsWith("'")) type = 'squote';
      else if (text.startsWith('*')) type = 'asterisk';
      return { text, type };
    });
    setKeywords(uniqueKeywords.slice(0, 15)); // Limit in small window
  }, [content, isMagicPenActive]);

  return (
    <motion.div 
      drag={!isExternal}
      dragMomentum={false}
      initial={isExternal ? { opacity: 1 } : { opacity: 0, scale: 0.9, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9, y: 20 }}
      className={`flex flex-col h-full bg-white overflow-hidden shadow-2xl floating-note ${isExternal ? '' : 'w-[calc(100vw-2rem)] sm:w-80 h-[28rem] sm:h-96 fixed bottom-20 sm:bottom-24 right-4 sm:right-8 z-[200] border border-black/5 rounded-[2rem] sm:rounded-[2.5rem]'}`}
    >
      <div className="p-4 flex justify-between items-center border-b border-black/5 bg-white/50 backdrop-blur-md">
        <div className="flex items-center gap-2">
          {!isExternal && <Monitor className="w-4 h-4 text-textDark" />}
          <span className="text-xs font-bold uppercase tracking-widest text-textDark/60">Floating Note</span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setIsMagicPenActive(!isMagicPenActive)} className={`p-1.5 rounded-lg transition-colors ${isMagicPenActive ? 'bg-primary/10 text-primary' : 'hover:bg-black/5 text-textSoft'}`} title="Magic Pen"><Wand2 className="w-3.5 h-3.5" /></button>
          <button onClick={onClose} className="p-1.5 hover:bg-red-50 hover:text-red-500 rounded-lg transition-colors ml-1"><X className="w-4 h-4" /></button>
        </div>
      </div>
      
      <div className="flex-1 relative flex flex-col min-h-0 bg-white">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(val: any) => onContentChange(val.target.value)}
          placeholder="Keep typing here..."
          className="w-full h-full p-4 resize-none outline-none text-textDark text-sm leading-relaxed bg-transparent font-medium"
          spellCheck="false"
          autoFocus
        />
        
        {isMagicPenActive && keywords.length > 0 && (
          <div className="px-4 pb-4 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {keywords.map((kw, i) => (
              <span key={i} className="px-2 py-0.5 bg-black/5 text-[9px] font-bold rounded-md text-textSoft">{kw.text}</span>
            ))}
          </div>
        )}
      </div>
      
      <div className="p-3 border-t border-black/5 flex flex-col gap-2">
        {onSyncToEntry && (
          <button
            onClick={() => {
              if (!content.trim()) return;
              onSyncToEntry();
              setSynced(true);
              setTimeout(() => setSynced(false), 2000);
            }}
            disabled={!content.trim()}
            className="w-full py-2 rounded-xl text-xs font-bold tracking-wide transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed bg-textDark text-white hover:bg-black shadow-sm hover:shadow-md active:scale-95"
          >
            {synced ? (
              <><Check className="w-3.5 h-3.5" /> Sent to Entry!</>
            ) : (
              <><ArrowRight className="w-3.5 h-3.5" /> Sync to Entry</>
            )}
          </button>
        )}
        {isExternal && (
          <p className="text-[9px] font-medium text-textSoft/40 text-center uppercase tracking-widest">
            Synced with SoulJournal
          </p>
        )}
      </div>
    </motion.div>
  );
};


// --- TTS HELPERS ---
const priorityKeywords = ['natural', 'online', 'google', 'neural', 'premium', 'enhanced'];
const femaleNames = ['aria', 'jenny', 'samantha', 'siri', 'zira', 'susan', 'victoria'];
const maleNames = ['guy', 'stefan', 'daniel', 'david', 'mark', 'paul', 'james', 'thomas'];

const getBestVoice = (voices: SpeechSynthesisVoice[], type: 'male' | 'female'): SpeechSynthesisVoice | null => {
  const candidates = voices.filter(v => v.lang.startsWith('en'));
  if (candidates.length === 0 && voices.length > 0) return voices[0];
  
  const sorted = [...candidates].sort((a, b) => {
    const aName = a.name.toLowerCase();
    const bName = b.name.toLowerCase();
    const aScore = priorityKeywords.reduce((acc, k) => acc + (aName.includes(k) ? 10 : 0), 0);
    const bScore = priorityKeywords.reduce((acc, k) => acc + (bName.includes(k) ? 10 : 0), 0);
    const targetNames = type === 'female' ? femaleNames : maleNames;
    const oppositeNames = type === 'female' ? maleNames : femaleNames;
    const aTarget = targetNames.some(n => aName.includes(n)) ? 15 : 0;
    const bTarget = targetNames.some(n => bName.includes(n)) ? 15 : 0;
    const aOpposite = oppositeNames.some(n => aName.includes(n)) ? -15 : 0;
    const bOpposite = oppositeNames.some(n => bName.includes(n)) ? -15 : 0;
    return (bScore + bTarget + bOpposite) - (aScore + aTarget + aOpposite);
  });
  return sorted[0];
};

const stopTTS = () => {
  (window as any).__ttsActive = false;
  clearTimeout((window as any).__ttsTimeout);
  const currentAudio = (window as any).__puterAudio;
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch(e) {}
    (window as any).__puterAudio = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
};

const playSentences = (
  textToRead: string, 
  onStart: () => void, 
  onEnd: () => void
) => {
  stopTTS();
  (window as any).__ttsActive = true;
  onStart();

  const currentHour = new Date().getHours();
  let greetingTime = 'Good evening';
  if (currentHour < 12) greetingTime = 'Good morning';
  else if (currentHour < 17) greetingTime = 'Good afternoon';
  
  const userName = localStorage.getItem('userName') || 'my friend';
  const introSentence = `${greetingTime}, ${userName}! I loved your journal, and I absolutely love to read it. Let me try!`;
  const outroSentence = `hey I loved your journal and I got some new ideas and informations. thank you for it! Bye!`;

  const stringToSplit = textToRead.replace(/#+/g, '. hey, it seems to be a heading. ');
  const rawContent = stringToSplit.split('.').map(s => s.trim()).filter(s => s.length > 0);
  const rawSentences = [introSentence, ...rawContent, outroSentence];

  let currentIndex = 0;
  
  const speakNextString = async () => {
    if (!(window as any).__ttsActive) { onEnd(); return; }
    if (currentIndex >= rawSentences.length) { (window as any).__ttsActive = false; onEnd(); return; }

    const textChunk = rawSentences[currentIndex];
    const isIntro = currentIndex === 0;
    const isOutro = currentIndex === rawSentences.length - 1;
    const isHeadingWow = textChunk.toLowerCase().includes('hey, it seems to be a heading');
    const skipPreprocess = isIntro || isOutro || isHeadingWow;
    const processedText = skipPreprocess ? textChunk : prepareTextForSpeech(textChunk);

    const puter = (window as any).puter;
    const isElectron = navigator.userAgent.toLowerCase().includes('electron');
    let puterWorked = false;

    // Use Puter.js ONLY on the website (not on Electron)
    if (!isElectron && puter && puter.ai) {
      try {
        console.log(`[TTS] Trying Puter.js for sentence ${currentIndex + 1}...`);
        const audio = await puter.ai.txt2speech(processedText, {
          provider: 'openai',
          model: 'tts-1',
          voice: currentIndex % 2 === 0 ? 'alloy' : 'shimmer'
        });
        
        if (!(window as any).__ttsActive) return;
        (window as any).__puterAudio = audio;
        
        // Universal Audio Bridge: Force source refresh
        const audioSrc = audio.src;
        if (audioSrc) {
           audio.load(); 
        }

        // Stabilization delay
        await new Promise(resolve => setTimeout(resolve, 800));
        if (!(window as any).__ttsActive) return;

        audio.onended = () => {
          if (!(window as any).__ttsActive) return;
          currentIndex++;
          (window as any).__ttsTimeout = setTimeout(speakNextString, (isIntro || isHeadingWow) ? 600 : 800);
        };
        
        audio.onerror = () => {
          speakNativeFallback(processedText, isIntro, isOutro, isHeadingWow);
        };

        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
             speakNativeFallback(processedText, isIntro, isOutro, isHeadingWow);
          });
        }
        puterWorked = true;
      } catch (err) {
        console.warn('[TTS] Puter generation failed, falling back to native.', err);
      }
    }

    if (!puterWorked) {
      speakNativeFallback(processedText, isIntro, isOutro, isHeadingWow);
    }
  };

  const speakNativeFallback = (text: string, isIntro: boolean, isOutro: boolean, isHeadingWow: boolean) => {
    if (!(window as any).__ttsActive) return;
    if (!('speechSynthesis' in window)) { onEnd(); return; }

    console.log(`[TTS] Playing native fallback for sentence ${currentIndex + 1}...`);
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const voiceSelection = currentIndex % 2 === 0 ? 'female' : 'male';
    const bestVoice = getBestVoice(voices, voiceSelection as 'female' | 'male');
    if (bestVoice) utterance.voice = bestVoice;

    if (isIntro || isOutro) {
      utterance.pitch = 1.4;
      utterance.rate = 1.1;
    } else if (isHeadingWow) {
      utterance.pitch = 1.5;
      utterance.rate = 1.1;
    } else {
      utterance.pitch = 1.0;
      utterance.rate = 0.9;
    }

    utterance.onend = () => {
      if (!(window as any).__ttsActive) return;
      currentIndex++;
      (window as any).__ttsTimeout = setTimeout(speakNextString, (isIntro || isHeadingWow) ? 600 : 800);
    };

    utterance.onerror = () => {
      currentIndex++;
      speakNextString();
    };

    window.speechSynthesis.speak(utterance);
  };

  speakNextString();
};

const CreateEntryModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSave: (entry: JournalEntry) => void;
  initialEntry?: JournalEntry | null;
  onFloatingToggle: (content: string, id: string | null) => void;
  pendingFloatingContent?: string;
}> = ({ isOpen, onClose, onSave, initialEntry, onFloatingToggle, pendingFloatingContent }) => {
  const [content, setContent] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const explorerRef = useRef<HTMLDivElement>(null);
  const PASTEL_COLORS = ['#F0FFF0', '#FFF0F5', '#F0F8FF', '#FFFFF0', '#FDF5E6', '#E6E6FA'];

  // Magic Pen / Keyword State
  const [isMagicPenActive, setIsMagicPenActive] = useState(false);
  const [keywords, setKeywords] = useState<{ text: string, type: string }[]>([]);
  
  // TTS State
  const [isReadingAloud, setIsReadingAloud] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (pendingFloatingContent) {
        setContent(pendingFloatingContent);
      } else if (initialEntry) {
        setContent(initialEntry.content);
      } else {
        setContent('');
      }
      setIsMagicPenActive(false);
      setIsReadingAloud(false);
      setKeywords([]);
      
      setTimeout(() => {
        textareaRef.current?.focus();
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.value.length;
          textareaRef.current.selectionEnd = textareaRef.current.value.length;
        }
      }, 100);
    }
  }, [isOpen, initialEntry, pendingFloatingContent]);

  // Keyword Extraction Effect
  useEffect(() => {
    if (!isMagicPenActive) {
      setKeywords([]);
      return;
    }

    const regex = /((?:https?:\/\/[^\s]+)|(?:#[#\w\d_]+)|(?:@[\w\d_]+)|(?:"[^"]*")|(?:'[^']*')|(?:\*[^*]+\*))/g;
    const matches = content.match(regex) || [];
    
    const uniqueKeywords = Array.from(new Set(matches)).map(text => {
      let type = 'url';
      if (text.startsWith('#')) type = 'hashtag';
      else if (text.startsWith('@')) type = 'mention';
      else if (text.startsWith('"')) type = 'dquote';
      else if (text.startsWith("'")) type = 'squote';
      else if (text.startsWith('*')) type = 'asterisk';
      return { text, type };
    });

    // Sort order: Hashtag, DQuote, SQuote, Mention, Asterisk, URL
    const typePriority: Record<string, number> = {
      'hashtag': 1,
      'dquote': 2,
      'squote': 3,
      'mention': 4,
      'asterisk': 5,
      'url': 6
    };

    const sortedKeywords = uniqueKeywords.sort((a, b) => typePriority[a.type] - typePriority[b.type]);
    setKeywords(sortedKeywords);

    if (matches.length > 0) {
      setTimeout(() => {
        explorerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 300);
    }
  }, [content, isMagicPenActive]);

  const handleKeywordClick = (keyword: string) => {
    if (!textareaRef.current) return;
    const index = content.indexOf(keyword);
    if (index !== -1) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(index, index + keyword.length);
      
      // Scroll to selection if possible (best effort for textarea)
      const lineHeight = 24; // approximate
      const charsPerLine = 40; // approximate
      const line = Math.floor(index / charsPerLine);
      textareaRef.current.scrollTop = line * lineHeight - 40;
    }
  };

  const speak = () => {
    if (isReadingAloud) {
      stopTTS();
      setIsReadingAloud(false);
      return;
    }
    playSentences(content, () => setIsReadingAloud(true), () => setIsReadingAloud(false));
  };

  const handleSave = () => {
    if (!content.trim()) return;
    if (initialEntry) {
      onSave({ ...initialEntry, content: content.trim() });
    } else {
      const randomColor = PASTEL_COLORS[Math.floor(Math.random() * PASTEL_COLORS.length)];
      onSave({ id: uuidv4(), content: content.trim(), createdAt: Date.now(), backgroundColor: randomColor });
    }
    stopTTS();
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40" />
          <div className="fixed inset-0 flex items-center justify-center p-4 z-50 pointer-events-none">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }} 
              transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }} 
              className={`w-full max-w-lg bg-card rounded-[2rem] shadow-[0_20px_60px_rgba(0,0,0,0.08)] p-6 sm:p-8 pointer-events-auto gemini-glow ${isMagicPenActive ? 'gemini-active' : ''}`}
            >
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-medium text-textDark">
                    {initialEntry ? 'Edit Entry' : 'New Entry'}
                  </h2>
                  <div className="flex items-center gap-1.5 bg-black/5 p-1 rounded-full ml-1">
                    <button
                      onClick={() => { setIsMagicPenActive(v => !v); }}
                      className={`p-2 rounded-full transition-all duration-300 ${isMagicPenActive ? 'bg-white text-textDark shadow-sm' : 'text-textSoft hover:text-textDark'}`}
                      title="Magic Pen: Explore Keywords"
                    >
                      <Wand2 className={`w-4 h-4 ${isMagicPenActive ? 'animate-pulse' : ''}`} />
                    </button>
                    <button
                      onClick={speak}
                      className={`p-2 rounded-full transition-all duration-300 ${isReadingAloud ? 'bg-white text-textDark shadow-sm' : 'text-textSoft hover:text-textDark'}`}
                      title={isReadingAloud ? "Stop Reading" : "Read Aloud"}
                    >
                      <Volume2 className={`w-4 h-4 ${isReadingAloud ? 'animate-bounce' : ''}`} />
                    </button>
                    <button
                      onClick={() => onFloatingToggle(content, initialEntry?.id || null)}
                      className={`hidden sm:block p-2 rounded-full transition-all duration-300 text-textSoft hover:text-textDark hover:bg-black/5`}
                      title="Pop out to Floating Note"
                    >
                      <Monitor className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                
                <button onClick={() => { stopTTS(); onClose(); }} className="p-2 text-textSoft hover:bg-black/5 rounded-full transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative">
                <textarea
                  ref={textareaRef}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="What's on your mind?"
                  className="w-full h-40 resize-none outline-none text-textDark text-[15px] leading-relaxed placeholder:text-textSoft/50 bg-transparent font-medium"
                  spellCheck="false"
                />
              </div>

              {/* Keyword Explorer Area */}
              <AnimatePresence>
                {isMagicPenActive && (
                  <motion.div 
                    ref={explorerRef}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-4 pt-4 border-t border-black/5">
                      <div className="flex items-center gap-2 mb-3">
                        <Sparkles className="w-3.5 h-3.5 text-textDark/40" />
                        <span className="text-[10px] uppercase tracking-widest font-bold text-textDark/40">Keywords Found</span>
                      </div>
                      <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto custom-scrollbar pr-2 pb-2">
                        {keywords.length > 0 ? (
                          keywords.map((kw, idx) => {
                            let colorClass = "bg-primary/10 text-primary";
                            if (kw.type === 'hashtag') colorClass = "bg-[#8b5cf6]/10 text-[#8b5cf6]";
                            if (kw.type === 'mention') colorClass = "bg-[#3b82f6]/10 text-[#3b82f6]";
                            if (kw.type === 'dquote') colorClass = "bg-[#ec4899]/10 text-[#ec4899]";
                            if (kw.type === 'squote') colorClass = "bg-[#f59e0b]/10 text-[#f59e0b]";
                            if (kw.type === 'asterisk') colorClass = "bg-[#10b981]/10 text-[#10b981]";

                            return (
                              <motion.button
                                initial={{ scale: 0.9, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ delay: idx * 0.05 }}
                                key={idx}
                                onClick={() => handleKeywordClick(kw.text)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${colorClass} hover:scale-105 transition-all flex items-center gap-1.5`}
                              >
                                {kw.text}
                              </motion.button>
                            );
                          })
                        ) : (
                          <span className="text-xs text-textSoft italic opacity-50">Start typing #tags, "quotes", or links...</span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              
              <div className="flex justify-end items-center mt-6">
                <button
                  onClick={handleSave}
                  disabled={!content.trim()}
                  className="px-6 py-2.5 bg-textDark text-white font-medium text-sm rounded-full hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {initialEntry ? 'Save Changes' : 'Save Entry'}
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const ViewEntryModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  entry: JournalEntry | null;
  onEdit: (entry: JournalEntry) => void;
  onFloatingToggle: (content: string, id: string | null) => void;
}> = ({ isOpen, onClose, entry, onEdit, onFloatingToggle }) => {
  const [isMagicPenActive, setIsMagicPenActive] = useState(false);
  const [keywords, setKeywords] = useState<{ text: string, type: string }[]>([]);
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const viewExplorerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setIsMagicPenActive(false);
      setIsReadingAloud(false);
      setKeywords([]);
    } else {
      stopTTS();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isMagicPenActive || !entry) {
      setKeywords([]);
      return;
    }

    const regex = /((?:https?:\/\/[^\s]+)|(?:#[#\w\d_]+)|(?:@[\w\d_]+)|(?:"[^"]*")|(?:'[^']*')|(?:\*[^*]+\*))/g;
    const matches = entry.content.match(regex) || [];
    
    const uniqueKeywords = Array.from(new Set(matches)).map(text => {
      let type = 'url';
      if (text.startsWith('#')) type = 'hashtag';
      else if (text.startsWith('@')) type = 'mention';
      else if (text.startsWith('"')) type = 'dquote';
      else if (text.startsWith("'")) type = 'squote';
      else if (text.startsWith('*')) type = 'asterisk';
      return { text, type };
    });

    const typePriority: Record<string, number> = {
      'hashtag': 1, 'dquote': 2, 'squote': 3, 'mention': 4, 'asterisk': 5, 'url': 6
    };

    const sortedKeywords = uniqueKeywords.sort((a, b) => typePriority[a.type] - typePriority[b.type]);
    setKeywords(sortedKeywords);

    if (matches.length > 0) {
      setTimeout(() => {
        viewExplorerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 300);
    }
  }, [entry, isMagicPenActive]);

  const [occurrenceIndices, setOccurrenceIndices] = useState<Record<string, number>>({});

  const speak = () => {
    if (!entry) return;
    if (isReadingAloud) {
      stopTTS();
      setIsReadingAloud(false);
      return;
    }
    playSentences(entry.content, () => setIsReadingAloud(true), () => setIsReadingAloud(false));
  };

  const handleKeywordClick = (keyword: string) => {
    const elements = document.querySelectorAll(`[data-keyword="${CSS.escape(keyword)}"]`);
    if (elements.length === 0) return;

    // Cycle through occurrences
    const currentIndex = occurrenceIndices[keyword] ?? 0;
    const nextIndex = (currentIndex + 1) % elements.length;
    setOccurrenceIndices(prev => ({ ...prev, [keyword]: nextIndex }));

    const target = elements[currentIndex] as HTMLElement;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Spotlight Effect
    target.classList.add('keyword-highlight-active');
    setTimeout(() => {
      target.classList.remove('keyword-highlight-active');
    }, 1500);
  };

  if (!entry) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { stopTTS(); onClose(); }} className="fixed inset-0 bg-background/80 backdrop-blur-md z-[60]" />
          <div className="fixed inset-0 flex items-center justify-center p-4 z-[70] pointer-events-none">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.9, y: 20 }} 
              transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }} 
              className={`w-full max-w-2xl bg-white rounded-[2.5rem] shadow-[0_30px_90px_rgba(0,0,0,0.12)] overflow-hidden pointer-events-auto flex flex-col max-h-[90vh] gemini-glow ${isMagicPenActive ? 'gemini-active' : ''}`}
              style={{ backgroundColor: entry.backgroundColor }}
            >
              <div className="p-6 sm:p-10 overflow-y-auto custom-scrollbar">
                <div className="flex justify-between items-center mb-8">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-bold text-textDark/40 uppercase tracking-[0.2em]">{format(entry.createdAt, 'MMMM d, yyyy')}</span>
                    <div className="flex items-center gap-1.5 bg-black/5 p-1 rounded-full w-fit">
                      <button
                        onClick={() => setIsMagicPenActive(!isMagicPenActive)}
                        className={`p-1.5 rounded-full transition-all duration-300 ${isMagicPenActive ? 'bg-white text-textDark shadow-sm' : 'text-textSoft hover:text-textDark'}`}
                        title="Magic Pen"
                      >
                        <Wand2 className={`w-3.5 h-3.5 ${isMagicPenActive ? 'animate-pulse' : ''}`} />
                      </button>
                      <button
                        onClick={speak}
                        className={`p-1.5 rounded-full transition-all duration-300 ${isReadingAloud ? 'bg-white text-textDark shadow-sm' : 'text-textSoft hover:text-textDark'}`}
                        title={isReadingAloud ? "Stop Reading" : "Read Aloud"}
                      >
                        <Volume2 className={`w-3.5 h-3.5 ${isReadingAloud ? 'animate-bounce' : ''}`} />
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { stopTTS(); onClose(); onEdit(entry); }} className="p-2.5 bg-black/5 rounded-full hover:bg-black/10 text-textDark/40 hover:text-textDark/80 transition-colors"><Edit2 className="w-5 h-5" /></button>
                    <button onClick={() => { onFloatingToggle(entry.content, entry.id); onClose(); }} className="hidden sm:inline-block p-2.5 bg-black/5 rounded-full hover:bg-black/10 text-textDark/40 hover:text-textDark transition-colors" title="Pop out"><Monitor className="w-5 h-5" /></button>
                    <button onClick={() => { stopTTS(); onClose(); }} className="p-2.5 bg-black/5 rounded-full hover:bg-black/10 text-textDark/40 hover:text-textDark transition-colors"><X className="w-5 h-5" /></button>
                  </div>
                </div>
                
                <div className="text-textDark font-medium text-lg sm:text-xl leading-relaxed whitespace-pre-wrap break-words overflow-wrap-anywhere mb-10" style={{ overflowWrap: 'anywhere' }}>
                  <HighlightText text={entry.content} />
                </div>

                {/* Video Previews in Modal */}
                {(() => {
                  const videoLinks = extractVideoLinks(entry.content);
                  if (videoLinks.length === 0) return null;
                  return (
                    <div className="flex flex-col gap-4 mb-10">
                      {videoLinks.map((url, index) => {
                        const thumb = getVideoThumbnail(url);
                        if (!thumb) return null;
                        return (
                          <a key={index} href={url} target="_blank" rel="noopener noreferrer" className="relative aspect-video rounded-3xl overflow-hidden group/video shadow-md hover:shadow-lg transition-all duration-300">
                            <img src={thumb} alt="Video thumbnail" className="w-full h-full object-cover group-hover/video:scale-105 transition-transform duration-500" />
                            <div className="absolute inset-0 bg-black/10 group-hover/video:bg-black/20 flex items-center justify-center">
                              <div className="w-16 h-16 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center text-textDark shadow-xl transform group-hover/video:scale-110 transition-transform">
                                <Play className="w-6 h-6 fill-current ml-0.5" />
                              </div>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Keyword Explorer in View Mode */}
                <AnimatePresence>
                  {isMagicPenActive && (
                    <motion.div 
                      ref={viewExplorerRef}
                      initial={{ height: 0, opacity: 0 }} 
                      animate={{ height: 'auto', opacity: 1 }} 
                      exit={{ height: 0, opacity: 0 }} 
                      className="overflow-hidden border-t border-black/5 pt-6 mt-6"
                    >
                      <div className="flex items-center gap-2 mb-4">
                        <Sparkles className="w-3.5 h-3.5 text-textDark/40" />
                        <span className="text-[10px] uppercase tracking-widest font-bold text-textDark/40">Keywords Explorer</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pb-6">
                        {keywords.length > 0 ? (
                          keywords.map((kw, idx) => {
                            let colorClass = "bg-primary/10 text-primary";
                            if (kw.type === 'hashtag') colorClass = "bg-[#8b5cf6]/10 text-[#8b5cf6]";
                            if (kw.type === 'mention') colorClass = "bg-[#3b82f6]/10 text-[#3b82f6]";
                            if (kw.type === 'dquote') colorClass = "bg-[#ec4899]/10 text-[#ec4899]";
                            if (kw.type === 'squote') colorClass = "bg-[#f59e0b]/10 text-[#f59e0b]";
                            if (kw.type === 'asterisk') colorClass = "bg-[#10b981]/10 text-[#10b981]";
                            return (
                              <motion.button 
                                initial={{ scale: 0.9, opacity: 0 }} 
                                animate={{ scale: 1, opacity: 1 }} 
                                transition={{ delay: idx * 0.05 }} 
                                key={idx} 
                                onClick={() => handleKeywordClick(kw.text)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${colorClass} hover:scale-105 transition-all outline-none`}
                              >
                                {kw.text}
                              </motion.button>
                            );
                          })
                        ) : (
                          <span className="text-xs text-textSoft italic opacity-50">No keywords found here.</span>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const Header: React.FC<{
  searchQuery: string;
  onSearchChange: (query: string) => void;
  user: UserProfile | null;
  onProfileClick: () => void;
}> = ({ searchQuery, onSearchChange, user, onProfileClick }) => (
  <header className="w-full pt-16 pb-12 flex flex-col items-center justify-center bg-transparent select-none relative">
    {user && (
      <div onClick={onProfileClick} className="fixed sm:absolute bottom-8 left-8 sm:bottom-auto sm:top-8 sm:left-0 flex items-center gap-3 z-50 cursor-pointer group/profile">
        <div className="w-10 h-10 rounded-2xl bg-white shadow-soft flex items-center justify-center overflow-hidden group-hover/profile:shadow-hover transition-all">
          {user.avatar.startsWith('http') ? <img src={user.avatar} alt={user.username} className="w-full h-full object-cover" /> : <span className="text-xl">{user.avatar}</span>}
        </div>
        <span className="text-sm font-medium text-textDark tracking-tight opacity-70 bg-white/50 sm:bg-transparent px-2 py-1 rounded-lg backdrop-blur-sm sm:backdrop-blur-none sm:p-0 group-hover/profile:opacity-100 transition-opacity">{user.username}</span>
      </div>
    )}
    <h1 className="text-4xl sm:text-5xl font-light text-textDark tracking-tight transition-all duration-300 italic">SoulJournal</h1>
    <p className="mt-3 text-sm sm:text-base text-textSoft font-normal tracking-wide opacity-80 mb-10">Your digital scrapbook.</p>
    <div className="relative w-full max-w-md group">
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-textSoft/50 group-focus-within:text-textDark transition-colors" />
      <input type="text" value={searchQuery} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search your soul..." className="w-full pl-12 pr-4 py-3 bg-white/50 border border-black/5 rounded-2xl outline-none text-sm text-textDark placeholder:text-textSoft/40 focus:bg-white focus:border-black/10 focus:shadow-soft transition-all" />
    </div>
  </header>
);

const JournalCard: React.FC<{
  entry: JournalEntry;
  onDelete: (id: string) => void;
  onEdit: (entry: JournalEntry) => void;
  onView: (entry: JournalEntry) => void;
}> = ({ entry, onDelete, onEdit, onView }) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleTouchStart = () => {
    timerRef.current = setTimeout(() => {
      setShowMobileMenu(true);
      if (window.navigator.vibrate) window.navigator.vibrate(50);
    }, 500);
  };

  const handleTouchEnd = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  };

  return (
    <motion.div 
      layout 
      initial={{ opacity: 0, scale: 0.95, y: 20 }} 
      animate={{ opacity: 1, scale: 1, y: 0 }} 
      exit={{ opacity: 0, scale: 0.9, y: 10 }} 
      transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }} 
      className="masonry-item relative p-6 sm:p-7 rounded-[2rem] shadow-soft hover:shadow-hover transition-shadow duration-300 group overflow-hidden cursor-pointer" 
      style={{ backgroundColor: entry.backgroundColor }} 
      onPointerDown={handleTouchStart} 
      onPointerUp={handleTouchEnd} 
      onPointerLeave={handleTouchEnd}
      onClick={() => onView(entry)}
    >
      <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200 hidden sm:flex gap-1 z-10">
        <button onClick={(e) => { e.stopPropagation(); onEdit(entry); }} className="p-2 bg-black/5 rounded-full hover:bg-black/10 text-textDark/40 hover:text-textDark/80 transition-colors"><Edit2 className="w-4 h-4" /></button>
        <button onClick={(e) => { e.stopPropagation(); onDelete(entry.id); }} className="p-2 bg-black/5 rounded-full hover:bg-black/10 text-textDark/40 hover:text-red-500 transition-colors"><Trash2 className="w-4 h-4" /></button>
      </div>
      <AnimatePresence>
        {showMobileMenu && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-white/80 backdrop-blur-md flex items-center justify-center gap-6 z-20 sm:hidden" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => { onEdit(entry); setShowMobileMenu(false); }} className="flex flex-col items-center gap-1.5 text-textDark"><div className="w-10 h-10 bg-white shadow-md rounded-full flex items-center justify-center text-textDark"><Edit2 className="w-4 h-4" /></div><span className="text-[10px] font-bold uppercase tracking-wider">Edit</span></button>
            <button onClick={() => { onDelete(entry.id); setShowMobileMenu(false); }} className="flex flex-col items-center gap-1.5 text-red-500"><div className="w-10 h-10 bg-white shadow-md rounded-full flex items-center justify-center text-red-500"><Trash2 className="w-4 h-4" /></div><span className="text-[10px] font-bold uppercase tracking-wider">Delete</span></button>
            <button onClick={() => setShowMobileMenu(false)} className="absolute top-3 right-3 p-1.5 text-textDark/30 bg-black/5 rounded-full"><X className="w-4 h-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="text-textDark font-medium text-[15px] leading-relaxed whitespace-pre-wrap mt-1 mb-6 break-words overflow-wrap-anywhere" style={{ overflowWrap: 'anywhere' }}>
        <HighlightText text={entry.content.length > 320 ? entry.content.substring(0, 310) + "..." : entry.content} />
        {entry.content.length > 320 && (
          <span className="ml-1 text-textDark/40 font-bold hover:text-textDark transition-colors">see more</span>
        )}
      </div>

      {/* Video Previews (only if not truncated or only a few) */}
      {(() => {
        const videoLinks = extractVideoLinks(entry.content);
        if (videoLinks.length === 0) return null;
        // If truncated, maybe only show one video preview or none to keep it tidy
        const previewLinks = entry.content.length > 320 ? videoLinks.slice(0, 1) : videoLinks;
        
        return (
          <div className="flex flex-col gap-3 mb-10">
            {previewLinks.map((url, index) => {
              const thumb = getVideoThumbnail(url);
              if (!thumb) return null;
              return (
                <div key={index} className="relative aspect-video rounded-2xl overflow-hidden group/video shadow-sm hover:shadow-md transition-all duration-300" onClick={(e) => e.stopPropagation()}>
                  <img src={thumb} alt="Video thumbnail" className="w-full h-full object-cover group-hover/video:scale-105 transition-transform duration-500" />
                  <div className="absolute inset-0 bg-black/10 group-hover/video:bg-black/20 transform-colors flex items-center justify-center">
                    <div className="w-12 h-12 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center text-textDark shadow-lg transform group-hover/video:scale-110 transition-transform duration-300">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="absolute inset-0 z-10" />
                </div>
              );
            })}
          </div>
        );
      })()}
      <div className="absolute bottom-5 left-6 sm:left-7"><span className="text-[11px] font-bold text-textDark/30 uppercase tracking-widest">{format(entry.createdAt, 'MMM d, yyyy')}</span></div>
    </motion.div>
  );
};

const Onboarding: React.FC<{ onComplete: (user: UserProfile, entries?: JournalEntry[]) => void }> = ({ onComplete }) => {
  const [step, setStep] = useState(0); // 0: Welcome choices, 1: Username, 2: Avatar, 3: Unique Code, 4: Login with Code
  const [username, setUsername] = useState('');
  const [avatar, setAvatar] = useState('');
  const [uniqueCode, setUniqueCode] = useState('');
  const [loginCode, setLoginCode] = useState('');
  const [error, setError] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  const AVATARS = [
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Felix',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Aneka',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Mia',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Jack',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Oliver',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Sasha',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Toby',
    'https://api.dicebear.com/9.x/thumbs/svg?seed=Lily'
  ];

  const generateCode = () => {
    return Math.random().toString(36).substring(2, 10).toUpperCase();
  };

  const handleFinishNewAccount = () => {
    const code = generateCode();
    setUniqueCode(code);
    setStep(3);
  };

  const handleComplete = () => {
    onComplete({ username, avatar, uniqueCode });
  };

  const handleLoginWithCode = async () => {
    if (!loginCode) return;
    setIsSyncing(true);
    setError('');
    try {
      const data = await loadFromFirebase(loginCode);
      if (data) {
        onComplete(data.user, data.entries);
      } else {
        setError('No account found for this code.');
      }
    } catch (err) {
      setError('Failed to connect to Firebase.');
    } finally {
      setIsSyncing(false);
    }
  };


  const slideVariants = {
    enter: (direction: number) => ({ x: direction > 0 ? 500 : -500, opacity: 0 }),
    center: { zIndex: 1, x: 0, opacity: 1 },
    exit: (direction: number) => ({ zIndex: 0, x: direction < 0 ? 500 : -500, opacity: 0 })
  };

  return (
    <div className="fixed inset-0 bg-background z-[100] flex items-center justify-center p-6 overflow-hidden">
      <div className="w-full max-w-sm relative min-h-[450px] flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="step0" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} className="flex flex-col items-center text-center">
              <h1 className="text-4xl font-light text-textDark mb-4 italic">Soul Journal.</h1>
              <p className="text-textSoft mb-12">Your private sanctuary for thoughts.</p>
              <button onClick={() => setStep(1)} className="w-full py-4 bg-textDark text-white rounded-3xl font-medium shadow-soft hover:scale-[1.02] transition-all mb-4">Start New Journal</button>
              <button onClick={() => setStep(4)} className="w-full py-4 bg-white border border-black/5 text-textDark rounded-3xl font-medium hover:bg-black/5 transition-all text-sm">Login to Old Account</button>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="step1" variants={slideVariants} initial="enter" animate="center" exit="exit" className="flex flex-col items-center text-center">
              <h2 className="text-3xl font-light text-textDark mb-4 italic">Welcome.</h2>
              <p className="text-textSoft mb-10">Choose a name for your private space.</p>
              <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Your username..." className="w-full px-6 py-4 bg-white border border-black/5 rounded-[2rem] outline-none text-textDark text-center text-lg" autoFocus onKeyDown={(e) => e.key === 'Enter' && username && setStep(2)} />
              <button disabled={!username.trim()} onClick={() => setStep(2)} className="mt-10 w-14 h-14 bg-textDark text-white rounded-full flex items-center justify-center shadow-soft hover:scale-105 disabled:opacity-30 transition-all"><ArrowRight className="w-6 h-6" /></button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="step2" variants={slideVariants} initial="enter" animate="center" exit="exit" className="flex flex-col items-center text-center">
              <h2 className="text-2xl font-light text-textDark mb-2 italic">Hi, {username}.</h2>
              <p className="text-textSoft mb-10">Pick a soul avatar.</p>
              <div className="grid grid-cols-4 gap-4 w-full">
                {AVATARS.map((url) => (
                  <button key={url} onClick={() => setAvatar(url)} className={`relative w-16 h-16 flex items-center justify-center rounded-3xl overflow-hidden transition-all ${avatar === url ? 'bg-textDark scale-110' : 'bg-white hover:bg-black/5'}`}><img src={url} alt="Avatar" className="w-full h-full object-cover" /></button>
                ))}
              </div>
              <button disabled={!avatar} onClick={handleFinishNewAccount} className="mt-10 w-14 h-14 bg-textDark text-white rounded-full flex items-center justify-center shadow-soft hover:scale-105 disabled:opacity-30 transition-all"><Check className="w-6 h-6" /></button>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div key="step3" variants={slideVariants} initial="enter" animate="center" exit="exit" className="flex flex-col items-center text-center">
              <h2 className="text-2xl font-light text-textDark mb-4 italic">Your Unique Sync Code</h2>
              <p className="text-textSoft mb-6 text-sm">Save this code! Use it to login on any device and keep your data synced.</p>
              <div className="bg-white border border-black/5 px-8 py-4 rounded-3xl mb-10">
                <span className="text-2xl font-bold tracking-[0.2em] text-textDark">{uniqueCode}</span>
              </div>
              <button onClick={handleComplete} className="w-full py-4 bg-textDark text-white rounded-3xl font-medium shadow-soft hover:scale-[1.02] transition-all">Enter My Journal</button>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div key="step4" variants={slideVariants} initial="enter" animate="center" exit="exit" className="flex flex-col items-center text-center">
              <button onClick={() => setStep(0)} className="absolute top-0 left-0 p-2 text-textSoft hover:text-textDark transition-colors italic">← Back</button>
              <h2 className="text-2xl font-light text-textDark mb-4 italic">Welcome Back.</h2>
              <p className="text-textSoft mb-10">Enter your unique sync code to restore your data.</p>
              <input type="text" value={loginCode} onChange={(e) => setLoginCode(e.target.value.toUpperCase())} placeholder="CODE1234" className="w-full px-6 py-4 bg-white border border-black/5 rounded-[2rem] outline-none text-textDark text-center text-xl font-bold tracking-[0.2em]" autoFocus />
              {error && <p className="mt-4 text-xs text-red-500 font-medium">{error}</p>}
              <button disabled={!loginCode || isSyncing} onClick={handleLoginWithCode} className="mt-10 w-full py-4 bg-textDark text-white rounded-3xl font-medium shadow-soft hover:scale-[1.02] disabled:opacity-30 transition-all flex items-center justify-center gap-2">
                {isSyncing ? 'Linking to Firebase...' : 'Restore Data'}
                {!isSyncing && <ArrowRight className="w-5 h-5" />}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

// --- MAIN APP ---

export default function App() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [viewingEntry, setViewingEntry] = useState<JournalEntry | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pipWindow, setPipWindow] = useState<any>(null);
  const [isFloatingMode, setIsFloatingMode] = useState(false);
  const [floatingContent, setFloatingContent] = useState('');
  const [floatingEntryId, setFloatingEntryId] = useState<string | null>(null);

  // Diagnostic for Puter.js in Electron
  useEffect(() => {
    const checkPuter = () => {
      const p = (window as any).puter;
      if (p && p.ai) {
        console.log("%c[SoulJournal] Puter.js successfully initialized! 🎙️💎", "color: #22c55e; font-weight: bold; font-size: 12px;");
      } else {
        console.warn("[SoulJournal] Puter.js not detected yet. Waiting...");
      }
    };
    
    // Check after 2 seconds to allow Electron/Serve to stabilize
    const timer = setTimeout(checkPuter, 2000);
    return () => clearTimeout(timer);
  }, []);

  const toggleFloatingNote = async (initialContent: string = '', entryId: string | null = null) => {
    console.log('[PiP] Toggle requested:', { isDev: !pipWindow });

    // If already in PiP, close it
    if (pipWindow) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }

    try {
      // For desktop, standard window.open works best with our Electron handler
      const pip = window.open('', 'Floating Note', 'width=340,height=500');
      
      if (!pip) {
        throw new Error('Window blocker or failed to open');
      }

      setFloatingContent(initialContent);
      setFloatingEntryId(entryId);
      setPipWindow(pip);

      // Define internal sync function
      (window as any).__floatingSyncToEntry = (content: string) => {
        setFloatingContent(content);
        if (entryId) {
           // We could add entry auto-update logic here
        }
      };

      // Set up simple body
      pip.document.body.style.margin = '0';
      pip.document.body.style.padding = '0';
      pip.document.body.style.overflow = 'hidden';
      pip.document.body.style.backgroundColor = 'white';
      pip.document.title = 'SoulJournal - Floating Note';

      // Copy styles
      [...document.styleSheets].forEach((styleSheet) => {
        try {
          if (styleSheet.cssRules) {
            const newStyle = pip.document.createElement('style');
            [...styleSheet.cssRules].forEach((rule) => {
              newStyle.appendChild(pip.document.createTextNode(rule.cssText));
            });
            pip.document.head.appendChild(newStyle);
          } else if (styleSheet.href) {
            const newLink = pip.document.createElement('link');
            newLink.rel = 'stylesheet';
            newLink.href = styleSheet.href;
            pip.document.head.appendChild(newLink);
          }
        } catch (e) {
          if (styleSheet.href) {
            const newLink = pip.document.createElement('link');
            newLink.rel = 'stylesheet';
            newLink.href = styleSheet.href;
            pip.document.head.appendChild(newLink);
          }
        }
      });

      const container = pip.document.createElement('div');
      container.id = 'pip-root';
      container.style.height = '100vh';
      pip.document.body.appendChild(container);

      const pipRoot = ReactDOM.createRoot(container);
      
      const renderPip = (content: string) => {
        pipRoot.render(
          <FloatingNoteUI 
            content={content} 
            onContentChange={(val) => {
              setFloatingContent(val);
            }} 
            onClose={() => pip.close()} 
            onSyncToEntry={() => {
              (window as any).__floatingSyncToEntry?.(content);
            }}
            isExternal
          />
        );
      };

      renderPip(initialContent);

      pip.addEventListener('beforeunload', () => {
        setPipWindow(null);
        setIsFloatingMode(false);
      });

      // Store a reference to the renderer to call it when floatingContent changes
      (pip as any).updateContent = renderPip;

    } catch (err: any) {
      console.error('[PiP] Failed to open window:', err);
      // Fallback to in-app floating mode
      setFloatingContent(initialContent);
      setFloatingEntryId(entryId);
      setIsFloatingMode(true);
    }
  };

  const [pendingFloatingContent, setPendingFloatingContent] = useState('');

  // syncFloatingToNewEntry: opens CreateEntryModal pre-filled with floating note text
  const syncFloatingToNewEntry = (overrideContent?: string) => {
    const textToSync = (overrideContent ?? floatingContent).trim();
    if (!textToSync) return;
    setEditingEntry(null);
    setPendingFloatingContent(textToSync);
    setIsModalOpen(true);
  };

  // Register on window so the PiP window can trigger it
  useEffect(() => {
    (window as any).__floatingSyncToEntry = syncFloatingToNewEntry;
    return () => { delete (window as any).__floatingSyncToEntry; };
  }, [floatingContent]);

  useEffect(() => {
    if (floatingEntryId && floatingContent) {
      const entry = entries.find(e => e.id === floatingEntryId);
      if (entry && entry.content !== floatingContent) {
        handleSaveEntry({ ...entry, content: floatingContent });
      }
    }
    
    // If PiP is open, re-render it
    if (pipWindow && (pipWindow as any).updateContent) {
      (pipWindow as any).updateContent(floatingContent);
    }
  }, [floatingContent]);

  useEffect(() => {
    const existingEntries = getEntries();
    const existingUser = getUser();
    setEntries(existingEntries);
    setUser(existingUser);
    setIsLoading(false);

    // Immediately push any existing local data to Firebase on startup
    if (existingUser && existingEntries.length > 0) {
      saveToFirebase(existingEntries, existingUser);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(err => {
            console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
          });
        } else { document.exitFullscreen(); }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSaveEntry = (entry: JournalEntry) => {
    const isUpdate = entries.some(e => e.id === entry.id);
    const updated = isUpdate ? updateEntry(entry) : addEntry(entry);
    setEntries(updated);
    setEditingEntry(null);
  };

  const filteredEntries = entries.filter(entry => entry.content.toLowerCase().includes(searchQuery.toLowerCase()));

  // Auto-sync effect
  useEffect(() => {
    if (user && entries.length > 0) {
      const timeout = setTimeout(() => {
        saveToFirebase(entries, user);
      }, 3000); // Debounce sync
      return () => clearTimeout(timeout);
    }
  }, [entries, user]);


  if (isLoading) return null;
  if (!user) return <Onboarding onComplete={(u, e) => { 
    saveUser(u); 
    setUser(u); 
    if (e) {
      saveEntries(e);
      setEntries(e);
    }
  }} />;

  return (
    <div className="min-h-screen relative max-w-[1400px] mx-auto px-5 sm:px-8 lg:px-12 pb-32">
      <Header searchQuery={searchQuery} onSearchChange={setSearchQuery} user={user} onProfileClick={() => setIsLogoutModalOpen(true)} />
      {entries.length === 0 ? (
        <div className="flex flex-col items-center justify-center mt-32 opacity-40 select-none">
          <p className="text-textDark font-medium text-xl tracking-tight italic">It's quiet here...</p>
          <p className="text-textSoft text-[15px] mt-2 font-normal">Tap the + button to add your first thought.</p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center mt-32 opacity-40 select-none">
          <p className="text-textDark font-medium text-xl tracking-tight">No matching entries found.</p>
          <p className="text-textSoft text-[15px] mt-2 font-normal">Try a different search term.</p>
        </div>
      ) : (
        <div className="masonry-grid mt-4">
          <AnimatePresence mode="popLayout">
            {filteredEntries.map(entry => (
              <JournalCard 
                key={entry.id} 
                entry={entry} 
                onDelete={id => setEntries(deleteEntry(id))} 
                onEdit={e => { setEditingEntry(e); setIsModalOpen(true); }} 
                onView={e => setViewingEntry(e)}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
      <FloatingActionButton onClick={() => setIsModalOpen(true)} />
      <div className="fixed bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background via-background/80 to-transparent pointer-events-none z-40" />
      <AnimatePresence>
        {isLogoutModalOpen && user && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsLogoutModalOpen(false)} className="fixed inset-0 bg-black/20 backdrop-blur-sm z-[60]" />
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 30, stiffness: 300 }} className="fixed bottom-0 left-0 right-0 bg-white rounded-t-[2rem] p-6 pb-10 z-[70] shadow-2xl max-w-md mx-auto">
              <div className="w-10 h-1 bg-black/5 rounded-full mx-auto mb-6" />
              <div className="flex flex-col items-center text-center">
                <div className="w-16 h-16 rounded-3xl bg-white shadow-soft flex items-center justify-center overflow-hidden mb-3">
                  {user.avatar.startsWith('http') ? <img src={user.avatar} alt={user.username} className="w-full h-full object-cover" /> : <span className="text-3xl">{user.avatar}</span>}
                </div>
                <h3 className="text-xl font-medium text-textDark mb-1 tracking-tight">{user.username}</h3>
                
                <div className="bg-black/5 rounded-2xl p-4 w-full my-6 flex flex-col items-center relative group">
                  <span className="text-[10px] uppercase font-bold text-textSoft/70 mb-1 tracking-widest">Your Sync Code</span>
                  <div className="flex gap-2 items-center">
                    <span className="text-xl font-bold tracking-[0.2em] text-textDark bg-white px-4 py-2 rounded-xl shadow-sm">{user.uniqueCode}</span>
                  </div>
                  <p className="text-[10px] text-textSoft/50 mt-3 max-w-[200px]">Use this code to login and restore your entries on any other browser or device.</p>
                </div>

                <div className="flex gap-3 w-full">
                  <button onClick={() => setIsLogoutModalOpen(false)} className="flex-1 py-3 bg-black/5 text-textDark font-bold rounded-xl hover:bg-black/10 transition-colors text-xs uppercase tracking-widest">Close</button>
                  <button onClick={() => { logoutUser(); setUser(null); setIsLogoutModalOpen(false); }} className="flex-1 py-3 bg-red-50 text-red-500 font-bold rounded-xl hover:bg-red-100 transition-colors text-xs uppercase tracking-widest flex items-center justify-center gap-2">
                    <LogOut className="w-3.5 h-3.5" /> Logout
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <CreateEntryModal 
        isOpen={isModalOpen} 
        onClose={() => { 
          setIsModalOpen(false); 
          setTimeout(() => { setEditingEntry(null); setPendingFloatingContent(''); }, 300);
        }} 
        onSave={handleSaveEntry} 
        initialEntry={editingEntry} 
        onFloatingToggle={toggleFloatingNote}
        pendingFloatingContent={pendingFloatingContent}
      />
      <ViewEntryModal isOpen={!!viewingEntry} onClose={() => setViewingEntry(null)} entry={viewingEntry} onEdit={(e) => { setViewingEntry(null); setEditingEntry(e); setIsModalOpen(true); }} onFloatingToggle={toggleFloatingNote} />
      {isFloatingMode && !pipWindow && (
        <FloatingNoteUI 
          content={floatingContent} 
          onContentChange={setFloatingContent} 
          onClose={() => setIsFloatingMode(false)}
          onSyncToEntry={syncFloatingToNewEntry}
        />
      )}
    </div>
  );
}

