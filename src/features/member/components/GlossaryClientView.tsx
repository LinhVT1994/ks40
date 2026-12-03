'use client';

import React, { useState, useMemo } from 'react';
import GlossaryExplorer from './GlossaryExplorer';
import GlossaryTermCard from './GlossaryTermCard';
import MemberContainer from '@/components/layout/MemberContainer';
import { motion, AnimatePresence } from 'framer-motion';
import { useDebounce } from '@/hooks/useDebounce';
import EmptyState from '@/components/shared/EmptyState';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

interface GlossaryClientViewProps {
  initialTerms: any[];
}

export default function GlossaryClientView({ initialTerms }: GlossaryClientViewProps) {
  const [search, setSearch] = useState('');
  const [letter, setLetter] = useState('');

  const debouncedSearch = useDebounce(search, 300);

  const filteredTerms = useMemo(() => {
    const s = debouncedSearch.toLowerCase().trim();
    return initialTerms.filter(t => {
      const matchesSearch = !s || 
        t.term.toLowerCase().includes(s) ||
        t.shortDef.toLowerCase().includes(s);
      
      const matchesLetter = !letter || (
        letter === '#' 
          ? !ALPHABET.includes(t.term[0].toUpperCase())
          : t.term[0].toUpperCase() === letter
      );

      return matchesSearch && matchesLetter;
    });
  }, [initialTerms, debouncedSearch, letter]);

  const grouped = useMemo(() => {
    return filteredTerms.reduce<Record<string, any[]>>((acc, t) => {
      const first = t.term[0].toUpperCase();
      const key = ALPHABET.includes(first) ? first : '#';
      acc[key] = acc[key] ?? [];
      acc[key].push(t);
      return acc;
    }, {});
  }, [filteredTerms]);

  const letters = useMemo(() => {
    return Object.keys(grouped).sort((a, b) => a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b));
  }, [grouped]);

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 transition-colors">
      <GlossaryExplorer
        search={search}
        letter={letter}
        topics={[]}
      />

      <MemberContainer>
        <div className="max-w-4xl mx-auto pb-24 px-4">
          <AnimatePresence mode="wait">
            {filteredTerms.length === 0 ? (
              <motion.div 
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="py-16"
              >
                <EmptyState bare className="py-0" art="search" title="Không tìm thấy thuật ngữ nào" description="Thử từ khoá khác hoặc bỏ bớt bộ lọc." />
              </motion.div>
            ) : (
              <motion.div 
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-16"
              >
                {letters.map(l => (
                  <div key={l} className="relative group/section">
                    <div className="flex items-center gap-6 mb-10 py-4 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm transition-colors">
                      <h2 className="text-5xl font-display font-medium text-primary">
                        {l}
                      </h2>
                    </div>
                    
                    <div className="grid sm:grid-cols-2 gap-6 sm:gap-8">
                      {grouped[l].map((t, i) => (
                        <GlossaryTermCard key={t.id} term={t} index={i} />
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </MemberContainer>
    </div>
  );
}
