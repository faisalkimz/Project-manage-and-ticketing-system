from datetime import timedelta

from .models import ResourceHoliday, WorkSchedule

DEFAULT_DAILY_HOURS = 8.0
DEFAULT_WORK_DAYS = '1,2,3,4,5'


def work_day_indexes(work_days):
    """Parse work day indices, where 0 is Monday and 6 is Sunday."""
    days = set()
    for part in str(work_days or '').split(','):
        part = part.strip()
        if part.isdigit() and 0 <= int(part) <= 6:
            days.add(int(part))
    return days or {1, 2, 3, 4, 5}


def dates_in_range(start_date, end_date):
    if start_date is None or end_date is None or end_date < start_date:
        return []
    return [
        start_date + timedelta(days=offset)
        for offset in range((end_date - start_date).days + 1)
    ]


def holiday_dates(user, start_date, end_date, working_weekdays):
    """Return holiday dates inside the range that fall on work days."""
    if start_date is None or end_date is None or end_date < start_date:
        return set()
    holidays = ResourceHoliday.objects.filter(
        user=user, start_date__lte=end_date, end_date__gte=start_date,
    ).values_list('start_date', 'end_date')
    found = set()
    for holiday_start, holiday_end in holidays:
        overlap_start = max(holiday_start, start_date)
        overlap_end = min(holiday_end, end_date)
        for day in dates_in_range(overlap_start, overlap_end):
            if day.weekday() in working_weekdays:
                found.add(day)
    return found


def capacity_summary(user, start_date, end_date):
    """Capacity hours after work schedule and holidays for a date range."""
    schedule = WorkSchedule.objects.filter(user=user).first()
    daily_hours = (
        float(schedule.daily_capacity_hours) if schedule else DEFAULT_DAILY_HOURS
    )
    work_days = schedule.work_days if schedule else DEFAULT_WORK_DAYS
    working_weekdays = work_day_indexes(work_days)
    working_days = [
        day for day in dates_in_range(start_date, end_date)
        if day.weekday() in working_weekdays
    ]
    holidays = holiday_dates(user, start_date, end_date, working_weekdays)
    remaining_days = max(0, len(working_days) - len(holidays))
    return {
        'capacity_hours': round(daily_hours * remaining_days, 2),
        'scheduled_hours': round(daily_hours * len(working_days), 2),
        'holiday_days': len(holidays),
    }
