import sqlalchemy as sa
from alembic import op

revision = "016_report_section_kind"
down_revision = "015_report_conversation_messages"
branch_labels = None
depends_on = None

REF_ALIASES = ("references", "reference", "bibliography", "works cited")


def upgrade():
    op.add_column("report_sections", sa.Column("kind", sa.String(32), nullable=True))
    aliases = ", ".join(f"'{a}'" for a in REF_ALIASES)
    op.execute(
        "UPDATE report_sections SET kind = CASE "
        f"WHEN lower(trim(section_key)) IN ({aliases}) OR lower(trim(title)) IN ({aliases}) "
        "THEN 'references' ELSE 'body' END"
    )


def downgrade():
    op.drop_column("report_sections", "kind")