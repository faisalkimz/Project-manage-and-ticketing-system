"""Validation and cleanup for saved project whiteboard shapes."""
import math

from rest_framework.exceptions import ValidationError

MAX_SHAPES = 500
MAX_POINTS = 2000
MAX_TEXT = 2000
SHAPE_TYPES = ('pen', 'rect', 'ellipse', 'arrow', 'text', 'note')
DEFAULT_COLORS = {
    'pen': '#1B1F27',
    'rect': '#1B1F27',
    'ellipse': '#1B1F27',
    'arrow': '#1B1F27',
    'text': '#1B1F27',
    'note': '#FDE68A',
}


def _number(value, name, low=-20000, high=20000):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValidationError({'shapes': f'{name} must be a number.'})
    if not math.isfinite(number) or number < low or number > high:
        raise ValidationError({'shapes': f'{name} is out of range.'})
    return round(number, 2)


def _color(value, default):
    text = str(value or '').strip()
    if len(text) in (4, 7) and text.startswith('#'):
        try:
            int(text[1:], 16)
            return text.lower()
        except ValueError:
            pass
    return default


def clean_whiteboard_shapes(raw):
    """Check the shapes list and return a clean copy to store."""
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValidationError({'shapes': 'Send the whiteboard shapes as a list.'})
    if len(raw) > MAX_SHAPES:
        raise ValidationError(
            {'shapes': f'A whiteboard can hold up to {MAX_SHAPES} shapes.'}
        )

    cleaned = []
    seen = set()
    for index, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ValidationError({'shapes': f'Shape {index + 1} must be an object.'})
        shape_type = item.get('type')
        if shape_type not in SHAPE_TYPES:
            raise ValidationError(
                {'shapes': f'Shape {index + 1} has an unsupported type.'}
            )
        shape_id = str(item.get('id') or f'shape_{index + 1}').strip()[:64]
        shape_id = shape_id or f'shape_{index + 1}'
        if shape_id in seen:
            shape_id = f'shape_{index + 1}'
            while shape_id in seen:
                shape_id = f'{shape_id}_x'
        seen.add(shape_id)

        shape = {
            'id': shape_id,
            'type': shape_type,
            'color': _color(item.get('color'), DEFAULT_COLORS[shape_type]),
        }
        if shape_type in ('pen', 'rect', 'ellipse', 'arrow', 'text'):
            shape['strokeWidth'] = _number(
                item.get('strokeWidth', 2), 'Stroke width', low=1, high=12,
            )

        if shape_type == 'pen':
            points = item.get('points')
            if not isinstance(points, list) or len(points) < 2:
                raise ValidationError(
                    {'shapes': f'Shape {index + 1}: a pen stroke needs points.'}
                )
            if len(points) > MAX_POINTS:
                raise ValidationError(
                    {'shapes': f'Shape {index + 1}: a pen stroke is too long.'}
                )
            clean_points = []
            for point in points:
                if not isinstance(point, (list, tuple)) or len(point) != 2:
                    raise ValidationError(
                        {'shapes': f'Shape {index + 1}: each pen point needs x and y.'}
                    )
                clean_points.append([
                    _number(point[0], 'Point x'),
                    _number(point[1], 'Point y'),
                ])
            shape['points'] = clean_points
        elif shape_type == 'text':
            shape['x'] = _number(item.get('x', 0), 'Text x')
            shape['y'] = _number(item.get('y', 0), 'Text y')
            shape['text'] = str(item.get('text') or '')[:MAX_TEXT]
            shape['fontSize'] = _number(
                item.get('fontSize', 18), 'Font size', low=8, high=200,
            )
        else:
            shape['x'] = _number(item.get('x', 0), 'Shape x')
            shape['y'] = _number(item.get('y', 0), 'Shape y')
            shape['w'] = _number(item.get('w', 0), 'Shape width')
            shape['h'] = _number(item.get('h', 0), 'Shape height')
            if shape_type == 'note':
                shape['text'] = str(item.get('text') or '')[:MAX_TEXT]
        cleaned.append(shape)
    return cleaned
