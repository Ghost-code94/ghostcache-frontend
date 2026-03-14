import React, { useMemo, useState } from 'react';
import Modal from 'react-modal';
import { FaRobot, FaPaperPlane } from 'react-icons/fa6';
import { apiFetch } from '../../../utils/api';

const MAX_QUESTION_LENGTH = 400;

function normalizeQuestion(value) {
  return value.replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function splitParagraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export default function ProductHelper() {
  const [isOpen, setIsOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const normalizedQuestion = useMemo(() => normalizeQuestion(question), [question]);
  const remainingChars = MAX_QUESTION_LENGTH - question.length;

  const openModal = () => setIsOpen(true);
  const closeModal = () => {
    if (isSubmitting) return;
    setIsOpen(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextQuestion = normalizedQuestion;
    if (nextQuestion.length < 2) {
      setError('Ask at least a short question.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    setAnswer('');
    setCitations([]);

    try {
      const response = await apiFetch('public/product-helper', {
        method: 'POST',
        json: { question: nextQuestion },
        showAuthToast: false,
        suppressAuthToast: true,
      });

      const payload = response?.data || {};
      setAnswer(String(payload.answer || '').trim());
      setCitations(Array.isArray(payload.citations) ? payload.citations : []);
    } catch (submitError) {
      setAnswer('');
      setCitations([]);
      setError(submitError?.message || 'Unable to reach GhostCache AI right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="product-helper-fab"
        onClick={openModal}
        aria-label="Open GhostCache product helper"
      >
        <span className="product-helper-fab__ring" />
        <FaRobot className="product-helper-fab__icon" />
      </button>

      <Modal
        isOpen={isOpen}
        onRequestClose={closeModal}
        overlayClassName="modal-overlay product-helper-overlay"
        className="modal-content product-helper-modal"
        contentLabel="GhostCache product helper"
      >
        <button className="close" onClick={closeModal} aria-label="Close GhostCache product helper">
          &times;
        </button>

        <div className="product-helper-modal__header">
          <div className="product-helper-modal__badge">
            <FaRobot />
          </div>
          <div>
            <p className="product-helper-modal__eyebrow">GhostCache AI</p>
            <h2 className="product-helper-modal__title">Ask a quick product question</h2>
          </div>
        </div>

        <p className="product-helper-modal__intro">
          Ask what GhostCache is, who it is for, or how it helps teams plan and execute.
        </p>

        <form onSubmit={handleSubmit} className="product-helper-form">
          <label htmlFor="product-helper-question">Question</label>
          <textarea
            id="product-helper-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value.slice(0, MAX_QUESTION_LENGTH))}
            placeholder="What makes GhostCache different from other collaboration tools?"
            rows={4}
            maxLength={MAX_QUESTION_LENGTH}
            disabled={isSubmitting}
          />

          <div className="product-helper-form__footer">
            <span className={`product-helper-form__count${remainingChars < 30 ? ' is-tight' : ''}`}>
              {remainingChars}
            </span>
            <button type="submit" className="product-helper-form__submit" disabled={isSubmitting}>
              <FaPaperPlane />
              <span>{isSubmitting ? 'Thinking...' : 'Ask'}</span>
            </button>
          </div>
        </form>

        {error ? <p className="product-helper-modal__error">{error}</p> : null}

        {answer ? (
          <section className="product-helper-answer" aria-live="polite">
            <p className="product-helper-answer__label">Answer</p>
            <div className="product-helper-answer__body">
              {splitParagraphs(answer).map((paragraph, index) => (
                <p key={`${paragraph.slice(0, 32)}-${index}`}>{paragraph}</p>
              ))}
            </div>

            {citations.length ? (
              <div className="product-helper-answer__sources">
                <p className="product-helper-answer__sources-label">Based on</p>
                <div className="product-helper-answer__chips">
                  {citations.map((citation) => (
                    <span
                      key={`${citation.title}-${citation.path || citation.repository || 'memory'}`}
                      className="product-helper-answer__chip"
                    >
                      {citation.title}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}
      </Modal>
    </>
  );
}
