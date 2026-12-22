import React from 'react';
import { BookOpen } from 'lucide-react';
import { GuideTopicId } from '../core/navigation';
import { Language } from '../core/types';

interface HowItWorksLinkProps {
  topic: GuideTopicId;
  language?: Language;
  onOpenGuide: (topic: GuideTopicId) => void;
}

export const HowItWorksLink: React.FC<HowItWorksLinkProps> = ({
  topic,
  language = 'en',
  onOpenGuide,
}) => {
  return (
    <button
      type="button"
      onClick={() => onOpenGuide(topic)}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 whitespace-nowrap transition-colors"
    >
      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
      <span>{language === 'ne' ? 'यो कसरी काम गर्छ →' : 'How this works →'}</span>
    </button>
  );
};
