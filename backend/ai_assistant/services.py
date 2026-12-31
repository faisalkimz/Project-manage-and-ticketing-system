import os
import time
import json
import logging
from datetime import date
from django.conf import settings
from .models import AIRequestLog

logger = logging.getLogger(__name__)

class AIService:
    @classmethod
    def _get_openai_client(cls):
        api_key = os.getenv('OPENAI_API_KEY')
        gemini_key = os.getenv('GEMINI_API_KEY')
        if not api_key and not gemini_key:
            return None
        try:
            from openai import OpenAI
            if api_key:
                return OpenAI(api_key=api_key)
            return OpenAI(
                api_key=gemini_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
            )
        except Exception as e:
            logger.error(f"Failed to initialize OpenAI client: {e}")
            return None

    @classmethod
    def get_status(cls):
        """Report whether a live AI provider is configured."""
        if os.getenv('OPENAI_API_KEY'):
            provider = 'OpenAI'
        elif os.getenv('GEMINI_API_KEY'):
            provider = 'Gemini'
        else:
            provider = ''
        configured = bool(provider) and cls._get_openai_client() is not None
        return {
            'configured': configured,
            'mode': 'AI' if configured else 'FALLBACK',
            'provider': provider if configured else '',
            'model': os.getenv('AI_MODEL', 'gpt-4o-mini') if configured else '',
            'message': (
                'Live AI is on.'
                if configured else
                'No AI provider key is set. AI features use built-in rules.'
            ),
        }

    @classmethod
    def generate_summary(cls, text, user=None, max_length=150):
        """
        Generate a concise summary of tasks, tickets, or project discussions.
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        output_text = ""
        tokens = 0
        status = "SUCCESS"

        if client and text.strip():
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": "You are an executive project management AI assistant. Provide a clear, concise, actionable summary of the following work item or discussion."},
                        {"role": "user", "content": text}
                    ],
                    max_tokens=max_length,
                    temperature=0.3
                )
                output_text = response.choices[0].message.content.strip()
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in generate_summary: {e}")
                status = "FAILED"
                output_text = cls._fallback_summary(text)
        else:
            output_text = cls._fallback_summary(text)

        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='SUMMARIZE',
                input_text=text[:1000],
                output_text=output_text,
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return output_text

    @classmethod
    def suggest_next_tasks(cls, project_name="", current_tasks=None, user=None):
        """
        Suggest recommended next sprint/project tasks based on context.
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        suggestions = []
        tokens = 0
        status = "SUCCESS"

        task_titles = [t.get('title', '') if isinstance(t, dict) else str(t) for t in (current_tasks or [])]
        context = f"Project: {project_name}\nCurrent tasks: {', '.join(task_titles)}"

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are an Agile Product Owner. Given project context and existing tasks, "
                                "recommend 3 to 5 logical next tasks. Return ONLY valid JSON in the format: "
                                '[{"title": "...", "description": "...", "priority": "HIGH|MEDIUM|LOW", "estimated_hours": 4}]'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.4
                )
                raw_json = response.choices[0].message.content.strip()
                # Clean code blocks if present
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                suggestions = json.loads(raw_json)
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in suggest_next_tasks: {e}")
                status = "FAILED"
                suggestions = cls._fallback_task_suggestions(project_name)
        else:
            suggestions = cls._fallback_task_suggestions(project_name)

        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='SUGGEST',
                input_text=context[:1000],
                output_text=json.dumps(suggestions),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return suggestions

    @classmethod
    def generate_project_plan(cls, description, project_name="", existing_tasks=None, user=None):
        """
        Turn a project description into a full plan with phases, milestones and tasks.
        """
        description = (description or '').strip()
        project_name = (project_name or '').strip() or 'New Project'
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        task_titles = [
            t.get('title', '') if isinstance(t, dict) else str(t)
            for t in (existing_tasks or [])
        ]
        context = (
            f"Project: {project_name}\n"
            f"Description: {description}\n"
            f"Existing tasks: {', '.join(task_titles[:30])}"
        )
        plan = None
        tokens = 0
        status = "SUCCESS"
        used_ai = False

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are an experienced project manager. Turn the project description into "
                                "a full project plan with phases, milestones and concrete tasks. Avoid duplicating "
                                "existing tasks. Return ONLY valid JSON in the format: "
                                '{"summary": "...", "phases": [{"name": "...", "description": "...", '
                                '"tasks": [{"title": "...", "description": "...", '
                                '"priority": "HIGH|MEDIUM|LOW|CRITICAL", "estimated_hours": 4}]}], '
                                '"milestones": [{"title": "...", "description": "..."}]}'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.3
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                plan = cls._normalize_project_plan(
                    json.loads(raw_json), description, project_name
                )
                tokens = response.usage.total_tokens if response.usage else 0
                if plan:
                    used_ai = True
            except Exception as e:
                logger.error(f"OpenAI error in generate_project_plan: {e}")
                status = "FAILED"
                plan = None

        if not plan:
            plan = cls._fallback_project_plan(description, project_name)

        plan['used_ai'] = used_ai
        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='GENERATE',
                input_text=context[:1000],
                output_text=json.dumps(plan),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return plan

    @classmethod
    def _normalize_project_plan(cls, raw, description, project_name):
        """Keep only safe, well-shaped phases, tasks and milestones from AI output."""
        if not isinstance(raw, dict):
            return None

        phases = []
        for phase in raw.get('phases') or []:
            if not isinstance(phase, dict):
                continue
            name = str(phase.get('name') or '').strip()[:255]
            tasks = []
            for task in phase.get('tasks') or []:
                if not isinstance(task, dict):
                    continue
                title = str(task.get('title') or '').strip()[:255]
                if not title:
                    continue
                priority = str(task.get('priority') or 'MEDIUM').upper()
                if priority not in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'):
                    priority = 'MEDIUM'
                try:
                    hours = float(task.get('estimated_hours') or 4)
                except (TypeError, ValueError):
                    hours = 4.0
                if hours <= 0:
                    hours = 4.0
                tasks.append({
                    'title': title,
                    'description': str(task.get('description') or '').strip()[:1000],
                    'priority': priority,
                    'estimated_hours': round(hours, 1),
                })
            if name and tasks:
                phases.append({
                    'name': name,
                    'description': str(phase.get('description') or '').strip()[:1000],
                    'tasks': tasks,
                })

        if not phases:
            return None

        milestones = []
        for milestone in raw.get('milestones') or []:
            if not isinstance(milestone, dict):
                continue
            title = str(milestone.get('title') or '').strip()[:255]
            if title:
                milestones.append({
                    'title': title,
                    'description': str(milestone.get('description') or '').strip()[:1000],
                })

        summary = str(raw.get('summary') or '').strip()[:2000]
        if not summary:
            summary = cls._fallback_plan_summary(description, project_name, phases)

        return cls._make_plan(project_name, summary, phases, milestones)

    @staticmethod
    def _plan_totals(phases):
        total_tasks = sum(len(phase['tasks']) for phase in phases)
        total_hours = round(
            sum(task['estimated_hours'] for phase in phases for task in phase['tasks']), 1
        )
        return total_tasks, total_hours

    @classmethod
    def _make_plan(cls, project_name, summary, phases, milestones):
        total_tasks, total_hours = cls._plan_totals(phases)
        return {
            'project_name': project_name,
            'summary': summary,
            'phases': phases,
            'milestones': milestones,
            'total_tasks': total_tasks,
            'total_hours': total_hours,
        }

    @classmethod
    def _fallback_plan_summary(cls, description, project_name, phases):
        total_tasks, total_hours = cls._plan_totals(phases)
        excerpt = ' '.join(description.split())[:140]
        return (
            f"Plan for {project_name}: {total_tasks} tasks across {len(phases)} phases, "
            f"about {total_hours} hours. Based on: {excerpt}"
        )

    @staticmethod
    def _fallback_project_plan(description, project_name):
        """Build a useful phased plan from the description when no AI key is set."""
        text = f"{description} {project_name}".lower()
        tailored = []
        rules = [
            (['mobile', 'ios', 'android', 'app store'], 'Build mobile app screens and navigation'),
            (['payment', 'checkout', 'ecommerce', 'e-commerce', 'shop', 'store'], 'Set up checkout and payment flow'),
            (['website', 'landing', 'portal', 'web app', 'webapp'], 'Build responsive pages and content structure'),
            (['api', 'backend', 'service', 'integration'], 'Design API endpoints and data models'),
            (['migration', 'migrate', 'import', 'legacy'], 'Map source data and migration rules'),
            (['analytics', 'dashboard', 'report', 'metric'], 'Define metrics and build dashboard views'),
            (['login', 'auth', 'signup', 'user account', 'roles'], 'Implement sign-up, login and roles'),
            (['notification', 'email', 'alert', 'push'], 'Add email and in-app notifications'),
            (['design', 'redesign', 'ux', 'brand'], 'Create wireframes and visual design'),
        ]
        for keywords, task_title in rules:
            if any(word in text for word in keywords) and task_title not in tailored:
                tailored.append(task_title)

        build_tasks = tailored[:3] or [
            'Implement the core product workflow',
            'Connect data storage and integrations',
            'Handle edge cases and error states',
        ]

        phases = [
            {
                'name': 'Discovery & Planning',
                'description': 'Agree on the goal, scope and constraints before work starts.',
                'tasks': [
                    {
                        'title': f'Define scope and success criteria for {project_name}',
                        'description': f'Turn this description into measurable goals: {description[:200]}',
                        'priority': 'HIGH', 'estimated_hours': 4,
                    },
                    {
                        'title': 'Confirm requirements with stakeholders',
                        'description': 'Review assumptions, risks and sign-off needs with the people involved.',
                        'priority': 'HIGH', 'estimated_hours': 3,
                    },
                    {
                        'title': 'Set up milestones, budget and project workspace',
                        'description': 'Break the work into phases, set target dates and prepare the board.',
                        'priority': 'MEDIUM', 'estimated_hours': 2,
                    },
                ],
            },
            {
                'name': 'Design & Setup',
                'description': 'Shape the solution and prepare the tools the team needs.',
                'tasks': [
                    {
                        'title': 'Create the solution outline and user flows',
                        'description': 'Map the main user journeys, screens or service steps.',
                        'priority': 'HIGH', 'estimated_hours': 4,
                    },
                    {
                        'title': 'Prepare the technical design and environment',
                        'description': 'Choose the stack, data model and environments for the build.',
                        'priority': 'MEDIUM', 'estimated_hours': 4,
                    },
                ],
            },
            {
                'name': 'Build',
                'description': 'Deliver the core work in small, testable increments.',
                'tasks': [
                    {
                        'title': task_title,
                        'description': 'Build and review this part of the solution against the agreed scope.',
                        'priority': 'HIGH', 'estimated_hours': 6,
                    }
                    for task_title in build_tasks
                ],
            },
            {
                'name': 'Test & Launch',
                'description': 'Check quality, prepare users and release the result.',
                'tasks': [
                    {
                        'title': 'Test the main flows and fix defects',
                        'description': 'Check the happy path and edge cases before release.',
                        'priority': 'HIGH', 'estimated_hours': 4,
                    },
                    {
                        'title': 'Prepare launch checklist and user guidance',
                        'description': 'Document how to use and support the delivered work.',
                        'priority': 'MEDIUM', 'estimated_hours': 2,
                    },
                    {
                        'title': 'Release, review and capture follow-up work',
                        'description': 'Launch the result, review outcomes and log remaining improvements.',
                        'priority': 'LOW', 'estimated_hours': 2,
                    },
                ],
            },
        ]
        for phase in phases:
            for task in phase['tasks']:
                task['title'] = task['title'][:255]

        milestones = [
            {'title': 'Scope approved', 'description': 'Goals, scope and success criteria are agreed.'},
            {'title': 'Design ready', 'description': 'Flows, technical design and environment are ready.'},
            {'title': 'Feature complete', 'description': 'Core build work is finished and ready for testing.'},
            {'title': 'Launch', 'description': 'Testing is done and the result is released.'},
        ]
        return AIService._make_plan(
            project_name,
            AIService._fallback_plan_summary(description, project_name, phases),
            phases,
            milestones,
        )

    @classmethod
    def extract_meeting_action_items(cls, notes, meeting_title="", attendees=None, user=None):
        """Extract concrete action items from meeting notes."""
        notes = (notes or '').strip()
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        attendee_names = [str(name) for name in (attendees or [])][:30]
        context = (
            f"Meeting: {meeting_title}\n"
            f"Attendees: {', '.join(attendee_names)}\n"
            f"Notes:\n{notes}"
        )
        items = None
        tokens = 0
        status = 'SUCCESS'
        used_ai = False

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            'role': 'system',
                            'content': (
                                'You extract concrete action items from meeting notes. Return ONLY valid JSON '
                                'as a list: [{"title": "...", "description": "...", "owner": "...", '
                                '"priority": "HIGH|MEDIUM|LOW|CRITICAL", "due_date": "YYYY-MM-DD or empty"}]'
                            ),
                        },
                        {'role': 'user', 'content': context},
                    ],
                    temperature=0.2,
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith('```'):
                    raw_json = raw_json.strip('`').replace('json\n', '', 1).strip()
                items = cls._normalize_action_items(json.loads(raw_json))
                tokens = response.usage.total_tokens if response.usage else 0
                if items is not None:
                    used_ai = True
            except Exception as e:
                logger.error(f"OpenAI error in extract_meeting_action_items: {e}")
                status = 'FAILED'
                items = None

        if items is None:
            items = cls._fallback_meeting_action_items(notes)

        elapsed_ms = int((time.time() - start_time) * 1000)
        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='GENERATE',
                input_text=context[:1000],
                output_text=json.dumps({'items': items}),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms,
            )
        return {'items': items, 'used_ai': used_ai}

    @staticmethod
    def _normalize_action_items(raw):
        """Keep only safe, well-shaped action items from AI output."""
        if not isinstance(raw, list):
            return None
        items = []
        for row in raw[:20]:
            if not isinstance(row, dict):
                continue
            title = str(row.get('title') or '').strip()[:255]
            if not title:
                continue
            priority = str(row.get('priority') or 'MEDIUM').upper()
            if priority not in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'):
                priority = 'MEDIUM'
            due_date = str(row.get('due_date') or '').strip()[:10]
            try:
                date.fromisoformat(due_date)
            except ValueError:
                due_date = ''
            items.append({
                'title': title,
                'description': str(row.get('description') or '').strip()[:1000],
                'owner': str(row.get('owner') or '').strip()[:120],
                'priority': priority,
                'due_date': due_date,
            })
        return items

    @staticmethod
    def _fallback_meeting_action_items(notes):
        """Extract action lines from notes when no AI key is set."""
        import re

        owner_label = re.compile(
            r'\b(?:owner|assigned to|assignee)\s*[:\-]\s*([A-Za-z][A-Za-z.\'-]*(?:\s+[A-Za-z][A-Za-z.\'-]*)?)',
            re.IGNORECASE,
        )
        owner_first = re.compile(r'^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:will|to|should)\s+(.+)$')
        due_pattern = re.compile(r'\b(?:due|by)\s+(\d{4}-\d{2}-\d{2})\b', re.IGNORECASE)
        action_words = (
            'will ', 'todo', 'action', 'follow up', 'follow-up', 'need to', 'needs to',
            'should ', 'assign', 'send ', 'prepare ', 'review ', 'update ', 'fix ', 'create ',
            'schedule ', 'share ', 'contact ', 'confirm ', 'draft ', 'implement ', 'test ', 'deploy ',
        )
        items = []
        seen = set()
        for raw_line in (notes or '').splitlines():
            line = raw_line.strip()
            line = re.sub(r'^(?:[-*\u2022]+|\d+[.)])\s*', '', line).strip()
            if len(line) < 4 or line.endswith(('?', ':')):
                continue
            if line.lower().rstrip('.') in ('action items', 'actions', 'agenda', 'notes', 'attendees'):
                continue
            lower = f' {line.lower()}'
            if not any(word in lower for word in action_words):
                continue
            owner = ''
            title = line
            first = owner_first.match(line)
            if first:
                owner, title = first.group(1), first.group(2)
            else:
                owner_match = owner_label.search(line)
                if owner_match:
                    owner = owner_match.group(1).strip()
                    title = owner_label.sub('', line).strip(' ,-:')
            due_date = ''
            due_match = due_pattern.search(title)
            if due_match:
                due_date = due_match.group(1)
                title = due_pattern.sub('', title).strip(' ,-:')
            title = title.strip(' .;:-')[:255]
            if title:
                title = title[0].upper() + title[1:]
            key = title.lower()
            if not title or key in seen:
                continue
            seen.add(key)
            priority = 'HIGH' if any(
                word in lower for word in ('urgent', 'asap', 'critical', 'blocker')
            ) else 'MEDIUM'
            items.append({
                'title': title,
                'description': line[:1000],
                'owner': owner[:120],
                'priority': priority,
                'due_date': due_date,
            })
            if len(items) >= 20:
                break
        return items

    AUTOMATION_TARGET_MODELS = ('task', 'ticket', 'project', 'document', 'timeentry', 'timesheet')
    AUTOMATION_TRIGGERS = (
        'STATUS_CHANGE', 'ASSIGNMENT', 'DUE_DATE_APPROACHING', 'OVERDUE', 'CREATED',
        'UPDATED', 'COMMENT_ADDED', 'PRIORITY_CHANGE', 'DUE_DATE_CHANGED',
        'SCHEDULED', 'FORM_SUBMITTED', 'APPROVAL_GRANTED',
    )
    AUTOMATION_CONDITION_FIELDS = ('status', 'priority', 'title', 'story_points')
    AUTOMATION_OPERATORS = (
        'eq', 'ne', 'in', 'not_in', 'icontains', 'startswith', 'endswith',
        'gte', 'lte', 'isnull',
    )
    AUTOMATION_ACTION_TYPES = (
        'send_notification', 'assign_to', 'update_status', 'set_priority',
        'set_due_date', 'create_task', 'update_project',
    )
    AUTOMATION_PRIORITIES = ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    AUTOMATION_STATUSES = (
        'TODO', 'IN_PROGRESS', 'REVIEW', 'DONE', 'OPEN', 'ON_HOLD',
        'RESOLVED', 'CLOSED', 'PLANNING', 'ACTIVE', 'COMPLETED', 'CANCELLED',
    )
    AUTOMATION_HEALTH = ('HEALTHY', 'AT_RISK', 'OFF_TRACK')

    @classmethod
    def suggest_automation_rules(cls, prompt, user=None):
        """Turn a plain-English workflow request into valid rule suggestions."""
        prompt = (prompt or '').strip()
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        suggestions = None
        tokens = 0
        status = 'SUCCESS'
        used_ai = False

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            'role': 'system',
                            'content': (
                                'You suggest workflow automation rules for a project tool. '
                                'Return ONLY valid JSON as a list of 1 to 3 rules: '
                                '[{"name": "...", "description": "...", '
                                '"target_model": "task|ticket|project|document|timeentry|timesheet", '
                                '"trigger_type": "STATUS_CHANGE|ASSIGNMENT|DUE_DATE_APPROACHING|OVERDUE|CREATED|UPDATED|COMMENT_ADDED|PRIORITY_CHANGE|DUE_DATE_CHANGED|SCHEDULED|FORM_SUBMITTED|APPROVAL_GRANTED", '
                                '"trigger_conditions": {"field__operator": "value"}, '
                                '"actions": [{"type": "send_notification|assign_to|update_status|set_priority|set_due_date|create_task|update_project", "message": "...", "status": "DONE", "priority": "HIGH", "due_in_days": 3, "title": "..."}], '
                                '"schedule_cron": "0 9 * * 1-5"}]'
                            ),
                        },
                        {'role': 'user', 'content': prompt},
                    ],
                    temperature=0.2,
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith('```'):
                    raw_json = raw_json.strip('`').replace('json\n', '', 1).strip()
                suggestions = cls._normalize_automation_suggestions(json.loads(raw_json))
                tokens = response.usage.total_tokens if response.usage else 0
                if suggestions:
                    used_ai = True
            except Exception as e:
                logger.error(f"OpenAI error in suggest_automation_rules: {e}")
                status = 'FAILED'
                suggestions = None

        if not suggestions:
            suggestions = cls._fallback_automation_suggestions(prompt)

        elapsed_ms = int((time.time() - start_time) * 1000)
        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='GENERATE',
                input_text=prompt[:1000],
                output_text=json.dumps({'suggestions': suggestions}),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms,
            )
        return {'suggestions': suggestions, 'used_ai': used_ai}

    @classmethod
    def _normalize_automation_suggestions(cls, raw):
        """Keep only suggestions that the automation API can accept."""
        if isinstance(raw, dict):
            raw = raw.get('suggestions')
        if not isinstance(raw, list):
            return None
        suggestions = []
        seen = set()
        for row in raw[:10]:
            if not isinstance(row, dict):
                continue
            name = str(row.get('name') or '').strip()[:120]
            if not name:
                continue
            target_model = str(row.get('target_model') or 'task').strip().lower()
            if target_model not in cls.AUTOMATION_TARGET_MODELS:
                continue
            trigger_type = str(row.get('trigger_type') or '').strip().upper()
            if trigger_type not in cls.AUTOMATION_TRIGGERS:
                continue
            raw_actions = row.get('actions')
            if not isinstance(raw_actions, list):
                continue
            actions = []
            for item in raw_actions[:5]:
                action = cls._normalize_rule_action(item)
                if action:
                    actions.append(action)
            if not actions:
                continue
            key = (name.lower(), target_model, trigger_type)
            if key in seen:
                continue
            seen.add(key)
            schedule_cron = ''
            if trigger_type == 'SCHEDULED':
                schedule_cron = str(row.get('schedule_cron') or '').strip()[:100]
                schedule_cron = schedule_cron or '0 9 * * 1-5'
            suggestions.append({
                'name': name,
                'description': str(row.get('description') or '').strip()[:500],
                'target_model': target_model,
                'trigger_type': trigger_type,
                'trigger_conditions': cls._normalize_rule_conditions(
                    row.get('trigger_conditions'), trigger_type
                ),
                'actions': actions,
                'is_scheduled': trigger_type == 'SCHEDULED',
                'schedule_cron': schedule_cron,
                'reason': str(row.get('reason') or '').strip()[:300],
            })
            if len(suggestions) >= 3:
                break
        return suggestions or None

    @classmethod
    def _normalize_rule_conditions(cls, raw, trigger_type):
        if trigger_type == 'DUE_DATE_APPROACHING':
            try:
                days = int((raw or {}).get('days_before', 1)) if isinstance(raw, dict) else 1
            except (TypeError, ValueError):
                days = 1
            return {'days_before': max(0, min(30, days))}
        if trigger_type in ('SCHEDULED', 'OVERDUE', 'FORM_SUBMITTED', 'APPROVAL_GRANTED'):
            return {}
        if not isinstance(raw, dict):
            return {}
        clean = {}
        for key, value in raw.items():
            if not isinstance(key, str):
                continue
            parts = key.split('__')
            field = parts[0]
            operator = parts[1].lower() if len(parts) > 1 else 'eq'
            if field not in cls.AUTOMATION_CONDITION_FIELDS:
                continue
            if operator not in cls.AUTOMATION_OPERATORS:
                continue
            if operator == 'isnull':
                if isinstance(value, str):
                    value = value.strip().lower() not in ('', 'false', '0', 'no')
                else:
                    value = bool(value)
                clean[f'{field}__{operator}'] = value
                continue
            if operator in ('in', 'not_in'):
                if isinstance(value, str):
                    value = value.split(',')
                if not isinstance(value, list):
                    continue
                value = [str(item).strip() for item in value if str(item).strip()][:20]
                if not value:
                    continue
                if field in ('status', 'priority'):
                    allowed = (cls.AUTOMATION_STATUSES if field == 'status'
                               else cls.AUTOMATION_PRIORITIES)
                    value = [item.upper() for item in value if item.upper() in allowed]
                    if not value:
                        continue
                elif field == 'story_points':
                    try:
                        value = [int(item) for item in value]
                    except (TypeError, ValueError):
                        continue
                else:
                    value = [item[:100] for item in value]
                clean[f'{field}__{operator}'] = value
                continue
            if field == 'status':
                value = str(value or '').strip().upper()
                if value not in cls.AUTOMATION_STATUSES:
                    continue
            elif field == 'priority':
                value = str(value or '').strip().upper()
                if value not in cls.AUTOMATION_PRIORITIES:
                    continue
            elif field == 'story_points':
                try:
                    value = int(value)
                except (TypeError, ValueError):
                    continue
            else:
                value = str(value or '').strip()[:100]
                if not value:
                    continue
            clean[f'{field}__{operator}'] = value
        return clean

    @classmethod
    def _normalize_rule_action(cls, raw):
        if not isinstance(raw, dict):
            return None
        action_type = str(raw.get('type') or '').strip().lower()
        action_type = {
            'notify': 'send_notification',
            'assign': 'assign_to',
            'auto_assign': 'assign_to',
        }.get(action_type, action_type)
        if action_type not in cls.AUTOMATION_ACTION_TYPES:
            return None
        if action_type == 'send_notification':
            return {
                'type': 'send_notification',
                'message': str(raw.get('message') or 'You have a new notification').strip()[:500],
                'verb': str(raw.get('verb') or 'requires your attention').strip()[:120],
            }
        if action_type == 'assign_to':
            # The user picks the assignee in the rule form. Never copy an AI user id.
            return {'type': 'assign_to'}
        if action_type == 'update_status':
            status = str(raw.get('status') or raw.get('value') or '').strip().upper()
            if status not in cls.AUTOMATION_STATUSES:
                return None
            return {'type': 'update_status', 'status': status}
        if action_type == 'set_priority':
            priority = str(raw.get('priority') or raw.get('value') or '').strip().upper()
            if priority not in cls.AUTOMATION_PRIORITIES:
                return None
            return {'type': 'set_priority', 'priority': priority}
        if action_type == 'set_due_date':
            try:
                days = int(raw.get('due_in_days', 3))
            except (TypeError, ValueError):
                days = 3
            return {'type': 'set_due_date', 'due_in_days': max(1, min(365, days))}
        if action_type == 'create_task':
            priority = str(raw.get('priority') or 'MEDIUM').strip().upper()
            if priority not in cls.AUTOMATION_PRIORITIES:
                priority = 'MEDIUM'
            try:
                days = int(raw.get('due_in_days', 3))
            except (TypeError, ValueError):
                days = 3
            return {
                'type': 'create_task',
                'title': str(raw.get('title') or 'Follow-up task').strip()[:255] or 'Follow-up task',
                'description': str(raw.get('description') or '').strip()[:1000],
                'priority': priority,
                'due_in_days': max(1, min(365, days)),
            }
        fields = raw.get('fields')
        if not isinstance(fields, dict):
            return None
        clean = {}
        for field in ('name', 'description', 'status', 'health_status', 'end_date'):
            if field not in fields:
                continue
            value = fields.get(field)
            if field == 'name':
                value = str(value or '').strip()[:255]
                if not value:
                    continue
            elif field == 'description':
                value = str(value or '').strip()[:1000]
            elif field == 'status':
                value = str(value or '').strip().upper()
                if value not in ('PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'):
                    continue
            elif field == 'health_status':
                value = str(value or '').strip().upper()
                if value not in cls.AUTOMATION_HEALTH:
                    continue
            else:
                value = str(value or '').strip()[:10]
                try:
                    date.fromisoformat(value)
                except ValueError:
                    continue
            clean[field] = value
        if not clean:
            return None
        return {'type': 'update_project', 'fields': clean}

    @classmethod
    def _fallback_automation_suggestions(cls, prompt):
        """Build rule suggestions from a plain-English prompt when no AI key is set."""
        import re

        prompt = ' '.join((prompt or '').split()).strip()
        text = prompt.lower()

        def has(*phrases):
            return any(phrase in text for phrase in phrases)

        is_ticket = has('ticket', 'bug', 'incident', 'customer issue')
        target_model = 'ticket' if is_ticket else 'task'

        trigger_type = 'CREATED'
        schedule_cron = ''
        days_before = 1
        if has('overdue', 'past due', 'late'):
            trigger_type = 'OVERDUE'
        elif has('due soon', 'due date approaching', 'approaching due', 'before due', 'before the due date'):
            trigger_type = 'DUE_DATE_APPROACHING'
            match = re.search(r'(\d+)\s+days?\s+before', text)
            if match:
                days_before = int(match.group(1))
        elif has('scheduled', 'schedule', 'daily', 'every day', 'weekly', 'every week'):
            trigger_type = 'SCHEDULED'
            schedule_cron = '0 9 * * *' if has('daily', 'every day') else '0 9 * * 1'
        elif has('assigned', 'assignment'):
            trigger_type = 'ASSIGNMENT'
        elif 'priority' in text and has('changes', 'becomes', 'change'):
            trigger_type = 'PRIORITY_CHANGE'
        elif has('status', 'moves to', 'moved to', 'marked as', 'completed', 'finished', 'done'):
            trigger_type = 'STATUS_CHANGE'
        elif has('updated', 'changed'):
            trigger_type = 'UPDATED'

        status = ''
        if has('in progress', 'in-progress', 'started'):
            status = 'IN_PROGRESS'
        elif has('review', 'qa'):
            status = 'REVIEW' if target_model == 'task' else 'IN_PROGRESS'
        elif has('done', 'completed', 'complete', 'finished'):
            status = 'DONE' if target_model == 'task' else 'RESOLVED'
        elif 'resolved' in text:
            status = 'RESOLVED' if target_model == 'ticket' else 'DONE'
        elif 'closed' in text:
            status = 'CLOSED' if target_model == 'ticket' else 'DONE'
        elif 'open' in text:
            status = 'OPEN' if target_model == 'ticket' else 'TODO'

        priority_condition = None
        chosen_priority = ''
        if has('critical', 'urgent', 'blocker'):
            priority_condition = {'priority__in': ['CRITICAL', 'HIGH']}
            chosen_priority = 'CRITICAL' if 'critical' in text else 'HIGH'
        elif has('high priority', 'high-priority'):
            priority_condition = {'priority__eq': 'HIGH'}
            chosen_priority = 'HIGH'
        elif has('low priority', 'low-priority'):
            priority_condition = {'priority__eq': 'LOW'}
            chosen_priority = 'LOW'
        elif 'medium priority' in text:
            priority_condition = {'priority__eq': 'MEDIUM'}
            chosen_priority = 'MEDIUM'

        actions = []
        match = re.search(r'(\d+)\s+days?', text)
        action_days = max(1, min(30, int(match.group(1)) if match else 3))
        if has('create a task', 'create task', 'follow-up task', 'follow up task', 'create a follow', 'subtask', 'new task') or ('create' in text and 'task' in text):
            actions.append({
                'type': 'create_task', 'title': 'Follow-up task', 'description': prompt[:500],
                'priority': chosen_priority or 'MEDIUM', 'due_in_days': action_days,
            })
        if has('assign to', 'assign it', 'assign the', 'assign someone') or ('assign' in text and 'assigned' not in text):
            actions.append({'type': 'assign_to'})
        if has('set priority', 'change priority', 'raise priority', 'lower priority', 'make it high', 'make it critical'):
            actions.append({'type': 'set_priority', 'priority': chosen_priority or 'HIGH'})
        if has('set due date', 'set the due date', 'push due date', 'extend due date'):
            actions.append({'type': 'set_due_date', 'due_in_days': action_days})
        if status and has('mark as', 'mark it as', 'set status', 'update status', 'move to', 'move it to'):
            actions.append({'type': 'update_status', 'status': status})
        if 'project' in text and has('health', 'at risk', 'off track'):
            health = 'AT_RISK' if 'at risk' in text else ('OFF_TRACK' if 'off track' in text else 'HEALTHY')
            actions.append({'type': 'update_project', 'fields': {'health_status': health}})
        if has('notify', 'notification', 'alert', 'email', 'tell', 'message', 'slack') or not actions:
            actions.append({
                'type': 'send_notification',
                'message': f'Automation rule matched: {prompt[:240]}',
                'verb': 'requires your attention',
            })

        conditions = {}
        action_types = {action['type'] for action in actions}
        if trigger_type == 'DUE_DATE_APPROACHING':
            conditions = {'days_before': max(0, min(30, days_before))}
        elif trigger_type not in ('SCHEDULED', 'OVERDUE', 'FORM_SUBMITTED', 'APPROVAL_GRANTED'):
            if priority_condition and 'set_priority' not in action_types:
                conditions.update(priority_condition)
            if status and 'update_status' not in action_types:
                conditions['status__eq'] = status

        base_name = (prompt.rstrip('.')[:80] or 'Automation rule')
        base_name = base_name[0].upper() + base_name[1:]
        labels = {
            'send_notification': 'Notify', 'assign_to': 'Assign',
            'update_status': 'Update status', 'set_priority': 'Set priority',
            'set_due_date': 'Set due date', 'create_task': 'Create task',
            'update_project': 'Update project',
        }
        suggestions = []
        for action in actions:
            name = base_name if len(actions) == 1 else f"{base_name}: {labels[action['type']]}"[:120]
            suggestions.append({
                'name': name,
                'description': f'Suggested from: "{prompt[:300]}"',
                'target_model': target_model,
                'trigger_type': trigger_type,
                'trigger_conditions': conditions,
                'actions': [action],
                'is_scheduled': trigger_type == 'SCHEDULED',
                'schedule_cron': schedule_cron,
                'reason': 'Built-in rules matched the words in your prompt.',
            })
        return cls._normalize_automation_suggestions(suggestions) or []

    @classmethod
    def breakdown_task(cls, title, description="", user=None):
        """
        Break down a parent task or epic into actionable subtasks.
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        subtasks = []
        tokens = 0
        status = "SUCCESS"
        context = f"Task Title: {title}\nDescription: {description}"

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a Senior Technical Lead. Break down the given task into 3-6 clear, actionable subtasks. "
                                "Return ONLY valid JSON format: "
                                '[{"title": "...", "priority": "HIGH|MEDIUM|LOW", "estimated_hours": 2}]'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.3
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                subtasks = json.loads(raw_json)
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in breakdown_task: {e}")
                status = "FAILED"
                subtasks = cls._fallback_task_breakdown(title)
        else:
            subtasks = cls._fallback_task_breakdown(title)

        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='GENERATE',
                input_text=context[:1000],
                output_text=json.dumps(subtasks),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return subtasks

    @classmethod
    def prioritize_ticket(cls, title, description="", customer_tier="STANDARD", user=None):
        """
        Analyze ticket urgency and impact, recommending priority and suggested tags.
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        result = {}
        tokens = 0
        status = "SUCCESS"
        context = f"Ticket: {title}\nDescription: {description}\nCustomer Tier: {customer_tier}"

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are an automated Customer Support Triage AI. Analyze the issue and determine "
                                "the appropriate priority (CRITICAL, HIGH, MEDIUM, LOW), estimated response SLA hours, "
                                "and recommended resolution category. Return ONLY JSON format: "
                                '{"priority": "HIGH", "category": "BUG|BILLING|FEATURE|SECURITY", "reasoning": "...", "sla_target_hours": 4}'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.2
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                result = json.loads(raw_json)
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in prioritize_ticket: {e}")
                status = "FAILED"
                result = cls._fallback_prioritize(title, description, customer_tier)
        else:
            result = cls._fallback_prioritize(title, description, customer_tier)

        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='PRIORITIZE',
                input_text=context[:1000],
                output_text=json.dumps(result),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return result

    @classmethod
    def analyze_project_risk(cls, project_data, user=None):
        """
        Analyze task completion rates, overdue counts, and velocity to predict delivery risk.
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        result = {}
        tokens = 0
        status = "SUCCESS"
        context = f"Project Metrics: {json.dumps(project_data)}"

        if client:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a Delivery Risk Management AI. Analyze the project metrics, "
                                "weekly history and trend direction (IMPROVING, WORSENING, STABLE, "
                                "UNKNOWN) and return JSON: "
                                '{"risk_level": "LOW|MEDIUM|HIGH|CRITICAL", "score": 85, "summary": "...", "recommendations": ["..."]}'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.3
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                result = json.loads(raw_json)
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in analyze_project_risk: {e}")
                status = "FAILED"
                result = cls._fallback_project_risk(project_data)
        else:
            result = cls._fallback_project_risk(project_data)

        result = cls._apply_risk_trend(result, project_data)

        elapsed_ms = int((time.time() - start_time) * 1000)

        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='ANALYZE',
                input_text=context[:1000],
                output_text=json.dumps(result),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )

        return result

    RISK_LEVELS = ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')

    @classmethod
    def _apply_risk_trend(cls, result, project_data):
        """Add weekly trend data and shift the risk level when the trend changes."""
        trend = project_data.get('trend') if isinstance(project_data, dict) else None
        if not isinstance(result, dict):
            result = {}
        result.setdefault('risk_level', 'LOW')
        result.setdefault('score', 75)
        result.setdefault('summary', '')
        result.setdefault('recommendations', [])
        if not isinstance(trend, dict):
            return result
        try:
            score = int(result.get('score') or 0)
        except (TypeError, ValueError):
            score = 75
        level = str(result.get('risk_level') or 'LOW').upper()
        if level not in cls.RISK_LEVELS:
            level = 'LOW'
        direction = trend.get('direction')
        reasons = trend.get('reasons') or []
        recommendations = [str(item) for item in (result.get('recommendations') or [])]
        summary = str(result.get('summary') or '').strip()

        if direction == 'WORSENING':
            index = cls.RISK_LEVELS.index(level)
            level = cls.RISK_LEVELS[min(index + 1, len(cls.RISK_LEVELS) - 1)]
            score = max(5, score - 15)
            if reasons:
                summary = (summary + ' ' if summary else '') + f'Trend is worsening: {reasons[0]}'
                note = f'Review the recent slowdown: {reasons[0]}'
                if note not in recommendations:
                    recommendations.insert(0, note)
        elif direction == 'IMPROVING':
            score = min(100, score + 5)
            if reasons:
                note = f'Recent trend is improving: {reasons[0]} Keep the current focus.'
                if note not in recommendations:
                    recommendations.append(note)

        result['risk_level'] = level
        result['score'] = score
        result['summary'] = summary
        result['recommendations'] = recommendations
        result['trend'] = trend
        return result

    # Alias method to match technical assessment specification
    suggest_task_breakdown = breakdown_task

    # --- Heuristic Fallbacks (when API key is unset or network offline) ---

    @staticmethod
    def _fallback_summary(text):
        cleaned = text.strip().replace('\r', '')
        lines = [line.strip() for line in cleaned.split('\n') if line.strip()]
        if not lines:
            return "No content available to summarize."
        if len(lines) == 1:
            first = lines[0]
            return first if len(first) <= 120 else f"{first[:117]}..."
        return f"Summary: {lines[0]} (Key points: {', '.join(lines[1:3])})"

    @staticmethod
    def _fallback_task_suggestions(project_name):
        return [
            {"title": "Architecture & Schema Review", "description": "Verify database indexes, relationships, and API contracts.", "priority": "HIGH", "estimated_hours": 4},
            {"title": "Automated Unit & Integration Tests", "description": "Write regression tests for core workflows and endpoints.", "priority": "HIGH", "estimated_hours": 6},
            {"title": "Security & Permission Audit", "description": "Ensure RBAC permissions guard every endpoint.", "priority": "MEDIUM", "estimated_hours": 3},
            {"title": "User Documentation & API Spec", "description": "Update Swagger docs and user onboarding guides.", "priority": "LOW", "estimated_hours": 2}
        ]

    @staticmethod
    def _fallback_task_breakdown(title):
        return [
            {"title": f"Requirements & Design for {title}", "priority": "MEDIUM", "estimated_hours": 2},
            {"title": f"Backend API & Database Implementation for {title}", "priority": "HIGH", "estimated_hours": 4},
            {"title": f"Frontend UI & Integration for {title}", "priority": "HIGH", "estimated_hours": 4},
            {"title": f"QA & Edge Case Testing for {title}", "priority": "MEDIUM", "estimated_hours": 2}
        ]

    @staticmethod
    def _fallback_prioritize(title, description, customer_tier):
        text = f"{title} {description}".lower()
        if any(w in text for w in ['down', 'outage', 'crash', 'security', 'vulnerability', 'data loss', 'urgent']):
            priority = 'CRITICAL'
            sla = 1
            cat = 'SECURITY' if 'security' in text else 'BUG'
        elif any(w in text for w in ['broken', 'error', 'fails', 'bug', 'cannot', 'blocked', 'payment']):
            priority = 'HIGH'
            sla = 4
            cat = 'BILLING' if 'payment' in text else 'BUG'
        elif any(w in text for w in ['feature', 'request', 'suggestion', 'idea', 'nice to have']):
            priority = 'LOW'
            sla = 48
            cat = 'FEATURE'
        else:
            priority = 'MEDIUM'
            sla = 24
            cat = 'BUG'

        if customer_tier.upper() in ['ENTERPRISE', 'VIP'] and priority in ['HIGH', 'MEDIUM']:
            sla = max(1, sla // 2)

        return {
            "priority": priority,
            "category": cat,
            "reasoning": f"Determined from keywords and customer tier '{customer_tier}'.",
            "sla_target_hours": sla
        }

    @staticmethod
    def _fallback_project_risk(project_data):
        overdue = project_data.get('overdue_tasks', 0)
        progress = project_data.get('progress', 0)
        total = project_data.get('total_tasks', 0)

        if overdue > 10 or (total > 0 and progress < 20 and overdue > 5):
            level = "CRITICAL"
            score = 30
            summary = "Critical overdue volume with low completion throughput."
            recs = ["Triage and deprioritize non-essential scope", "Reassign blocked tasks", "Extend milestone delivery window"]
        elif overdue > 5:
            level = "HIGH"
            score = 55
            summary = "Moderate schedule slippage with accumulating overdue tasks."
            recs = ["Conduct standup blocker review", "Limit work-in-progress (WIP)"]
        elif overdue > 0:
            level = "MEDIUM"
            score = 75
            summary = "Minor delivery slippage detected; manageable within current sprint."
            recs = ["Focus on resolving overdue items today"]
        else:
            level = "LOW"
            score = 95
            summary = "Project health is on track with zero overdue tasks."
            recs = ["Maintain current sprint velocity"]

        return {
            "risk_level": level,
            "score": score,
            "summary": summary,
            "recommendations": recs
        }

    @classmethod
    def generate_retrospective(cls, sprint_name, sprint_tasks=None, user=None, done_statuses=None):
        """
        Generate an AI sprint retrospective (what_went_well, what_could_be_improved, action_items).
        """
        start_time = time.time()
        client = cls._get_openai_client()
        model = os.getenv('AI_MODEL', 'gpt-4o-mini')
        tasks_list = sprint_tasks or []
        done_set = set(done_statuses) if done_statuses else {'DONE'}
        done = [t for t in tasks_list if t.get('status') in done_set]
        blocked_or_open = [t for t in tasks_list if t.get('status') not in done_set]
        high_prio = [t for t in blocked_or_open if t.get('priority') in ('HIGH', 'CRITICAL')]
        context = f"Sprint: {sprint_name}\nCompleted: {len(done)}/{len(tasks_list)}\nOpen/Incomplete: {[t.get('title') for t in blocked_or_open[:10]]}"
        tokens = 0
        status = "SUCCESS"
        result = {}

        if client and tasks_list:
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are an Agile Scrum Master. Generate a sprint retrospective JSON with keys: "
                                '{"what_went_well": "...", "what_could_be_improved": "...", "action_items": "..."}'
                            )
                        },
                        {"role": "user", "content": context}
                    ],
                    temperature=0.4
                )
                raw_json = response.choices[0].message.content.strip()
                if raw_json.startswith("```"):
                    raw_json = raw_json.strip("`").replace("json\n", "", 1).strip()
                result = json.loads(raw_json)
                tokens = response.usage.total_tokens if response.usage else 0
            except Exception as e:
                logger.error(f"OpenAI error in generate_retrospective: {e}")
                status = "FAILED"
                result = {}

        if not result:
            total = len(tasks_list)
            rate = round((len(done) / total * 100), 1) if total > 0 else 0
            top_done = ', '.join(t.get('title', 'Task') for t in done[:3]) or 'core deliverables'
            result = {
                "what_went_well": f"{sprint_name} achieved a {rate}% completion rate ({len(done)}/{total} tasks), delivering {top_done}.",
                "what_could_be_improved": (
                    f"{len(blocked_or_open)} task(s) carried over, including {len(high_prio)} high/critical priority items."
                    if blocked_or_open else "Sprint scope was fully cleared; refine story estimation accuracy for next cycle."
                ),
                "action_items": (
                    "Break down carry-over tasks earlier in sprint planning and run mid-sprint blocker triage."
                    if blocked_or_open else "Maintain current WIP limits and document sprint learnings."
                ),
            }

        elapsed_ms = int((time.time() - start_time) * 1000)
        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='GENERATE',
                input_text=context[:1000],
                output_text=json.dumps(result),
                status=status,
                tokens_used=tokens,
                processing_time_ms=elapsed_ms
            )
        return result

    @classmethod
    def balance_workload(cls, project_name, tasks=None, members=None, user=None, done_statuses=None):
        """
        Analyze open task distribution across members and recommend predictive reassignments.
        """
        start_time = time.time()
        done_set = set(done_statuses) if done_statuses else {'DONE'}
        tasks_list = [t for t in (tasks or []) if t.get('status') not in done_set]
        members_list = members or []

        if not members_list:
            return {"recommendations": [], "summary": "No team members available for balancing."}

        counts = {m['id']: 0 for m in members_list}
        names = {m['id']: m['username'] for m in members_list}
        for t in tasks_list:
            uid = t.get('assigned_to')
            if uid in counts:
                counts[uid] += 1

        avg = len(tasks_list) / max(1, len(members_list))
        recommendations = []

        # Greedy rebalance: move tasks from most loaded (> avg + 0.5) to least loaded (< avg)
        mutable_counts = dict(counts)
        for t in tasks_list:
            from_id = t.get('assigned_to')
            if from_id not in mutable_counts:
                continue
            if mutable_counts[from_id] <= max(2, avg + 0.5):
                continue
            target_id = min(mutable_counts, key=mutable_counts.get)
            if target_id == from_id or mutable_counts[target_id] >= mutable_counts[from_id] - 1:
                continue
            recommendations.append({
                "task_id": t['id'],
                "task_title": t.get('title', f"Task #{t['id']}"),
                "priority": t.get('priority', 'MEDIUM'),
                "from_user_id": from_id,
                "from_username": names.get(from_id, 'Unknown'),
                "to_user_id": target_id,
                "to_username": names.get(target_id, 'Unknown'),
                "reason": f"{names.get(from_id)} has {mutable_counts[from_id]} open tasks vs {names.get(target_id)} ({mutable_counts[target_id]}).",
            })
            mutable_counts[from_id] -= 1
            mutable_counts[target_id] += 1

        summary = (
            f"Found {len(recommendations)} reassignment recommendation(s) across {len(members_list)} members in {project_name}."
            if recommendations else f"Workload is well balanced across {len(members_list)} members in {project_name}."
        )
        elapsed_ms = int((time.time() - start_time) * 1000)
        if user and user.is_authenticated:
            AIRequestLog.objects.create(
                user=user,
                request_type='SUGGEST',
                input_text=f"Balance workload for {project_name}: {len(tasks_list)} open tasks, {len(members_list)} members",
                output_text=json.dumps({"recommendations": recommendations, "summary": summary}),
                status='SUCCESS',
                tokens_used=0,
                processing_time_ms=elapsed_ms
            )
        return {"recommendations": recommendations, "summary": summary}
