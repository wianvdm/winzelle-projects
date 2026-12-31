import { storySection, whatsappLabels } from '../../content/next/index.ts'
import { usePickState } from '../pick-state.tsx'
import { buildWhatsAppLink, messageFor } from '../whatsapp.ts'
import './closing.css'
import './sign-off.css'

const STORY_SECTION_ID = 'wz-story'
const STORY_TITLE_ID = 'wz-story-title'
const SIGNOFF_LABEL = 'Sign-off'

/** Story WhatsApp link: its own message until a symptom or trade is chosen. */
function useStoryWhatsAppHref(): string {
  return buildWhatsAppLink(messageFor('story', usePickState()))
}

/** The family's pinned note, with the Afrikaans motto slip tucked under it. */
function SignOff() {
  return (
    <aside className="wz-signoff" aria-label={SIGNOFF_LABEL}>
      <div className="wz-signoff-note wz-pin">
        <blockquote className="wz-signoff-quote">
          {storySection.signoffQuote}
        </blockquote>
        <svg
          className="wz-signoff-rule"
          viewBox="0 0 76 8"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M2 5.2C14 2.6 30 6.4 46 4c9-1.4 19-1.8 28-.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        <p className="wz-signoff-signature">{storySection.signoffAuthor}</p>
      </div>
      <p className="wz-signoff-slip" lang="af">
        <span className="wz-signoff-motto">{storySection.signoffMotto}</span>{' '}
        <span className="wz-signoff-verse wz-voice">
          {storySection.signoffMottoVerse}
        </span>
      </p>
    </aside>
  )
}

/** Our story (spec S5): the short sheet and the sign-off. */
export function Story() {
  const whatsappHref = useStoryWhatsAppHref()

  return (
    <section id={STORY_SECTION_ID} aria-labelledby={STORY_TITLE_ID}>
      <div className="wz-wrap wz-story-board">
        <article className="wz-story-sheet wz-pin">
          <h2 className="wz-h2" id={STORY_TITLE_ID}>
            {storySection.heading}
          </h2>
          <h3 className="wz-h3">{storySection.todayHeading}</h3>
          <p>{storySection.todayText}</p>
          <h3 className="wz-h3">{storySection.beforeHeading}</h3>
          {storySection.beforeParagraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <a
            className="wz-whatsapp"
            href={whatsappHref}
            target="_blank"
            rel="noopener"
          >
            {whatsappLabels.general}
          </a>
        </article>
        <SignOff />
      </div>
    </section>
  )
}
