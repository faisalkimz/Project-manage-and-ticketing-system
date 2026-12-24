import os
import time
import json
import logging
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
                                "You are a Delivery Risk Management AI. Analyze the project metrics "
                                "(total tasks, overdue tasks, completion rate, velocity) and return JSON: "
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
