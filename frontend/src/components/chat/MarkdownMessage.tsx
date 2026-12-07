import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const markdownComponents: Components = {
  p: ({ children }) => (
    <p className="my-1.5 whitespace-pre-line first:mt-0 last:mb-0">{children}</p>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic text-ink-muted">{children}</em>,
  h1: ({ children }) => (
    <h2 className="mb-1.5 mt-3 text-[15px] font-semibold leading-6 text-ink first:mt-0">{children}</h2>
  ),
  h2: ({ children }) => (
    <h3 className="mb-1.5 mt-3 text-[14px] font-semibold leading-6 text-ink first:mt-0">{children}</h3>
  ),
  h3: ({ children }) => (
    <h4 className="mb-1 mt-2.5 text-[13.5px] font-semibold leading-6 text-ink first:mt-0">{children}</h4>
  ),
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-5 marker:text-brand-500">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5 marker:font-medium marker:text-brand-600">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-brand-200 bg-brand-50/60 py-1 pl-3 pr-2 text-ink-muted">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-line" />,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-2 transition hover:text-brand-800"
    >
      {children}
    </a>
  ),
  code: ({ children, className }) => (
    <code className={`rounded bg-brand-50 px-1 py-0.5 font-mono text-[0.9em] text-brand-900 ${className ?? ""}`}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-brand-900 p-3 text-[12px] leading-5 text-brand-50 [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full min-w-[420px] border-collapse text-left text-[12px] leading-5">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-brand-50 text-ink">{children}</thead>,
  th: ({ children }) => <th className="border border-line px-2.5 py-1.5 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-line px-2.5 py-1.5 align-top">{children}</td>,
  input: ({ checked, disabled }) => (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      className="mr-1.5 h-3.5 w-3.5 accent-brand-600"
      readOnly
    />
  ),
};

interface Props {
  content: string;
  className?: string;
}

/** 把助手返回的 Markdown 文本渲染为安全的富文本消息。 */
export function MarkdownMessage({ content, className = "" }: Props) {
  if (!content.trim()) return null;

  return (
    <div className={className} data-testid="markdown-message">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents} skipHtml>
        {content}
      </ReactMarkdown>
    </div>
  );
}
