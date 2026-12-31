import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Play, Search } from "lucide-react";
import { Card, CardRow } from "../../components/card/Card";
import { Button, TextInput } from "../../components/ui";
import { helpClip } from "../../help/clips";
import { HELP_GROUPS, HELP_TOPICS, helpHref, plain, searchHelp } from "../../help/topics";
import { useConfig } from "../../lib/config";
import { goToStop } from "../../tour/tourStore";
import { LEGAL_NAV } from "../legal/content";
import { supportMailto } from "./support";
import "./help.css";

/** Help (D-WEB-52): the handbook, the demo videos, the tour again, and a person to write to. */
export function HelpPage() {
  const { config } = useConfig();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const supportEmail = config?.supportEmail ?? "tech@thefitbud.com";
  const hits = useMemo(() => searchHelp(query), [query]);
  const searching = query.trim().length > 1;
  const clips = HELP_TOPICS.filter((topic) => topic.clip);

  return (
    <div className="hb" data-testid="screen-settings-help">
      <header className="hb-head">
        <div>
          <h1>Help</h1>
          <p>Short answers for every part of FitBud.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            navigate("/");
            goToStop(0);
          }}
        >
          Take the tour
        </Button>
      </header>

      <div className="hb-search">
        <TextInput
          type="search"
          className="is-search"
          prefix={<Search className="ui-i" strokeWidth={1.75} aria-hidden />}
          aria-label="Search help"
          placeholder="Search help, like “resend invite”"
          value={query}
          onChange={setQuery}
        />
      </div>

      {searching ? (
        <Card
          title={hits.length ? "Answers" : "Nothing found"}
          count={hits.length || undefined}
          sub={hits.length ? undefined : `No answer has “${query.trim()}” in it. Try one word, or write to us.`}
          className="hb-hits"
        >
          <ul className="fc-list" aria-live="polite">
            {hits.map(({ topic, answer }) => (
              <li key={`${topic.id}-${answer?.id ?? ""}`}>
                <CardRow
                  to={helpHref(topic, answer)}
                  title={answer?.q ?? topic.title}
                  sub={answer ? plain(answer.a[0] ?? "") : topic.summary}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <>
          <section aria-labelledby="hb-watch-title">
            <h2 id="hb-watch-title" className="hb-h2">
              Watch how it’s done
            </h2>
            <ul className="hb-clips">
              {clips.map((topic) => {
                const clip = helpClip(topic.clip!);
                return (
                  <li key={topic.id}>
                    <Link to={helpHref(topic)} state={{ play: true }}>
                      <span className="hb-poster">
                        <img src={clip.poster} alt="" loading="lazy" width={1280} height={800} />
                        <span className="hb-poster-play">
                          <Play size={16} fill="currentColor" strokeWidth={0} aria-hidden />
                        </span>
                      </span>
                      <b>{topic.title}</b>
                      <span className="hb-clip-len">{Math.round(clip.seconds)} seconds</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="hb-book-title">
            <h2 id="hb-book-title" className="hb-h2">
              Handbook
            </h2>
            <div className="hb-groups">
              {HELP_GROUPS.map((group) => (
                <Card key={group.id} title={group.title} level={3}>
                  <ul className="fc-list">
                    {group.topics.map((topic) => (
                      <li key={topic.id}>
                        <CardRow to={helpHref(topic)} title={topic.title} sub={topic.summary} />
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
              <Card title="Legal" sub="What you and your clients agree to" level={3}>
                <nav aria-label="Legal">
                  <ul className="fc-list">
                    {LEGAL_NAV.map((item) => (
                      <li key={item.path}>
                        <CardRow to={item.path} title={item.label} />
                      </li>
                    ))}
                  </ul>
                </nav>
              </Card>
            </div>
          </section>
        </>
      )}

      <Support email={supportEmail} />
    </div>
  );
}

export function Support({ email }: { email: string }) {
  return (
    <section className="fc hb-support" aria-labelledby="hb-support-title">
      <div>
        <h2 id="hb-support-title">Still stuck?</h2>
        <p>Write to {email}. We’ll get back to you within a day.</p>
      </div>
      <a className="ui-btn ui-btn-secondary" href={supportMailto(email)}>
        Email FitBud support
      </a>
    </section>
  );
}
