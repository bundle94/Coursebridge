-- Creates ten published courses owned by one creator, each with sections and lessons.
--
-- Run it against the deployment's database once the creator account exists:
--   Render -> your Postgres -> Connect -> psql, then paste this file.
--
-- Safe to run twice: a course whose slug is already there is skipped, so a partial run
-- can simply be repeated.

DO $$
DECLARE
  -- ── EDIT THIS ────────────────────────────────────────────────────────────────
  creator_email text := 'you@example.com';
  -- ─────────────────────────────────────────────────────────────────────────────

  -- A real, CORS-enabled CC0 clip, so every lesson actually plays.
  video_url text := 'https://mdn.github.io/shared-assets/videos/flower.mp4';

  creator_id uuid;
  course_id  uuid;
  section_id uuid;
  made       int := 0;
  skipped    int := 0;

  c           record;
  section_no  int;
  lesson_no   int;
  section_name text;
BEGIN
  SELECT "Id" INTO creator_id FROM users WHERE lower("Email") = lower(creator_email);

  IF creator_id IS NULL THEN
    RAISE EXCEPTION 'No user with email %. Register the creator account first.', creator_email;
  END IF;

  -- The account must be able to own courses; a Student role would hide them from the studio.
  UPDATE users SET "Role" = 2 WHERE "Id" = creator_id AND "Role" = 1;

  FOR c IN
    SELECT * FROM (VALUES
      ('Design Systems in Practice',        'Design',      'Tokens, components and the discipline that keeps them honest.',                     false, 79.00),
      ('Accessible Interfaces End to End',  'Design',      'Keyboard, screen reader and low vision users, handled properly.',                   true,   0.00),
      ('APIs That Survive Contact',         'Engineering', 'Versioning, failure modes and contracts you can keep for years.',                   false, 129.00),
      ('Testing Without the Theatre',       'Engineering', 'Tests that catch real defects instead of decorating a coverage report.',            false,  99.00),
      ('SQL for People Who Ship',           'Data',        'Querying, indexing and reading a plan without guessing.',                           false,  89.00),
      ('Dashboards People Actually Read',   'Data',        'Choosing the form, the colour and the number that answers the question.',           true,   0.00),
      ('The Freelance Pricing Playbook',    'Business',    'Setting a rate, holding it, and writing the proposal that justifies it.',           false, 149.00),
      ('Running Small Teams Well',          'Business',    'One to ones, feedback and the meetings worth keeping.',                             false, 109.00),
      ('Spanish for Working Life',          'Languages',   'The hundred phrases that cover most of a working day.',                             true,   0.00),
      ('Sleep, Focus and Recovery',         'Wellbeing',   'What the evidence supports, and what it does not.',                                 false,  59.00)
    ) AS t(title, category, summary, is_free, price)
  LOOP
    IF EXISTS (SELECT 1 FROM courses WHERE "Slug" = lower(regexp_replace(c.title, '[^a-zA-Z0-9]+', '-', 'g'))) THEN
      skipped := skipped + 1;
      CONTINUE;
    END IF;

    course_id := gen_random_uuid();

    INSERT INTO courses (
      "Id", "CreatorId", "Title", "Slug", "Description", "DescriptionText", "Summary",
      "Category", "IsFree", "Price", "Currency", "IsPublished",
      "CreatedAt", "UpdatedAt", "ReviewStatus", "ReviewedAt", "SubmittedForReviewAt",
      "TimesReturned", "IsPromoted", "PromoClicks", "PromoImpressions"
    ) VALUES (
      course_id, creator_id, c.title,
      lower(regexp_replace(c.title, '[^a-zA-Z0-9]+', '-', 'g')),
      -- HTML, not markdown: RichText renders markup and falls back to preformatted
      -- plain text when it finds none, so '## heading' would appear literally.
      '<p>' || c.summary || '</p>'
        || '<h3>What this course covers</h3>'
        || '<ul>'
        || '<li><strong>The groundwork</strong> &mdash; the ideas everything else rests on, stated plainly.</li>'
        || '<li><strong>The practice</strong> &mdash; worked examples you can follow along with.</li>'
        || '<li><strong>The judgement calls</strong> &mdash; where the rules stop and the trade-offs begin.</li>'
        || '</ul>'
        || '<blockquote><p>Every section ends with something you can apply to work you already have.</p></blockquote>'
        || '<h3>Who it is for</h3>'
        || '<p>People who have done some of this before and want to do it deliberately. '
        || 'No prior certification is assumed.</p>',
      -- The plain-text twin, which is what search reads.
      c.summary || ' What this course covers: the groundwork, the practice, '
        || 'and the judgement calls. Who it is for: people who have done some of this '
        || 'before and want to do it deliberately.',
      c.summary, c.category, c.is_free, c.price, 'EUR', true,
      -- Spread the creation dates so "New" has a meaningful order.
      now() - (make_interval(days => made * 3)), now(),
      3, now() - interval '1 day', now() - interval '2 days',
      0, false, 0, 0
    );

    -- Three sections, four lessons each.
    FOR section_no IN 1..3 LOOP
      section_name := CASE section_no
        WHEN 1 THEN 'Foundations'
        WHEN 2 THEN 'In practice'
        ELSE 'Going further'
      END;

      section_id := gen_random_uuid();
      INSERT INTO course_sections ("Id", "CourseId", "Title", "Position")
      VALUES (section_id, course_id, section_name, section_no);

      FOR lesson_no IN 1..4 LOOP
        INSERT INTO lessons (
          "Id", "CourseId", "SectionId", "Title", "Description", "Position",
          "VideoUrl", "DurationSeconds", "IsPreview",
          "TranscriptionAttempts", "TranscriptionStatus"
        ) VALUES (
          gen_random_uuid(), course_id, section_id,
          section_name || ': part ' || lesson_no,
          'A short, self-contained lesson you can finish in a sitting.',
          (section_no - 1) * 4 + lesson_no,
          video_url,
          -- 7 to 16 minutes, varied so totals are not suspiciously round.
          420 + ((section_no * 4 + lesson_no) * 37) % 540,
          -- The opening lesson is free to watch, as a sample.
          section_no = 1 AND lesson_no = 1,
          0, 1
        );
      END LOOP;
    END LOOP;

    made := made + 1;
  END LOOP;

  RAISE NOTICE 'Created % courses (% skipped, already present) for %', made, skipped, creator_email;
END $$;
