import { useEffect } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { BackLink } from "../../components/BackLink";
import { Card, CardRow } from "../../components/card/Card";
import { helpClip } from "../../help/clips";
import { HELP_GROUPS, HELP_TOPICS, helpHref, helpTopic } from "../../help/topics";
import { useConfig } from "../../lib/config";
import { HelpClip } from "./HelpClip";
import { Support } from "./HelpPage";
import { Rich } from "./Rich";
import "./help.css";

/** One topic of the handbook: the video and its steps, then the questions with their answers. */
export function HelpTopicPage() {
  const { topic: id } = useParams();
  const { hash, state } = useLocation();
  const { config } = useConfig();
  const topic = helpTopic(id);
  const answerId = hash.slice(1);

  useEffect(() => {
    if (!answerId) return;
    const node = document.getElementById(answerId);
    node?.scrollIntoView({ block: "center" });
    node?.focus({ preventScroll: true });
  }, [answerId, id]);

  if (!topic) return <Navigate to="/settings/help" replace />;

  const group = HELP_GROUPS.find((one) => one.topics.includes(topic))!;
  const next = HELP_TOPICS[HELP_TOPICS.indexOf(topic) + 1];
  const steps = topic.steps ?? [];

  return (
    <div className="hb is-topic" data-testid="screen-help-topic">
      <header className="hb-head">
        <div>
          <BackLink to="/settings/help">Help</BackLink>
          <h1>{topic.title}</h1>
          <p>{topic.summary}</p>
        </div>
        {topic.open ? (
          <Link className="ui-btn ui-btn-secondary" to={topic.open.to}>
            Open {topic.open.label}
          </Link>
        ) : null}
      </header>

      <div className="hb-cols">
        <div className="hb-main">
          {steps.length > 0 ? (
            <section className="fc hb-how" aria-label="Step by step">
              {topic.clip ? (
                <HelpClip
                  key={topic.id}
                  clip={helpClip(topic.clip)}
                  title={topic.title}
                  steps={steps}
                  autoPlay={Boolean((state as { play?: boolean } | null)?.play)}
                />
              ) : (
                <ol className="hb-steps is-read">
                  {steps.map((step) => (
                    <li key={step}>
                      <p>
                        <Rich text={step} />
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ) : null}

          <section className="fc hb-answers" aria-label="Questions and answers">
            {topic.answers.map((answer) => (
              <article
                key={answer.id}
                id={answer.id}
                tabIndex={-1}
                className={answer.id === answerId ? "is-asked" : undefined}
              >
                <h2>{answer.q}</h2>
                {answer.a.map((text) => (
                  <p key={text}>
                    <Rich text={text} />
                  </p>
                ))}
              </article>
            ))}
          </section>

          {next ? (
            <Link className="hb-next" to={helpHref(next)}>
              <span>
                <small>Next</small>
                <b>{next.title}</b>
              </span>
              <ArrowRight size={18} strokeWidth={2} aria-hidden />
            </Link>
          ) : null}
        </div>

        <aside className="hb-side">
          <Card title={group.title}>
            <nav aria-label={group.title}>
              <ul className="fc-list">
                {group.topics.map((one) => (
                  <li key={one.id} className={one === topic ? "is-here" : undefined}>
                    {one === topic ? (
                      <CardRow title={<span aria-current="page">{one.title}</span>} />
                    ) : (
                      <CardRow to={helpHref(one)} title={one.title} />
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          </Card>
          <Support email={config?.supportEmail ?? "tech@thefitbud.com"} />
        </aside>
      </div>
    </div>
  );
}
