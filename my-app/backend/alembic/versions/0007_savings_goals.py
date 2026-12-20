"""Add savings_goals table for personal savings pots (กระปุกออมเงิน)."""
from alembic import op
import sqlalchemy as sa

revision = '0007'
down_revision = '0006'

def upgrade():
    op.create_table(
        'savings_goals',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('user_id', sa.String(36), sa.ForeignKey('users.id'), nullable=False, index=True),
        sa.Column('name', sa.String(80), nullable=False),
        sa.Column('target_amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('current_amount', sa.Numeric(14, 2), nullable=False, server_default='0'),
        sa.Column('target_date', sa.Date(), nullable=True),
        sa.Column('color', sa.String(7), nullable=False, server_default='#346538'),
        sa.Column('notes', sa.String(400), nullable=False, server_default=''),
    )

def downgrade():
    op.drop_table('savings_goals')
